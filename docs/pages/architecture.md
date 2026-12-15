# Core architecture {#architecture}

[TOC]

This page describes the product as it runs at the MVP: its components, the
workflow model, what happens when something fails, and the data it stores.
The reasons behind each choice are in the pages linked from each section.

## 1. Components

```text
 web client (React)        mobile client (Flutter)
          \                     /
           \   HTTPS, JSON, JWT /
            v                  v
   +-------------------------------------+         +--------------------+
   | server (NestJS)                     |         | third parties      |
   |  API: auth, OAuth, workflows, runs  |<------->| GitHub, Discord    |
   |  hooks: poll the Actions            |         +--------------------+
   +-------------------------------------+                   ^
        |  records runs        |  queues run ids             |
        v                      v                             |
   PostgreSQL <-------- Redis (BullMQ) ------> runners (NestJS, same image)
        ^                                         |  execute the nodes
        +-----------------------------------------+  record their results
```

| Component | Role | Code |
| --------- | ---- | ---- |
| Server | HTTP API for both clients, OAuth connections, hooks that detect the Actions and start the runs | `backend/src/main.ts` |
| Runners | Take the runs from the queue and execute their nodes, one or more processes | `backend/src/runner.ts` |
| PostgreSQL | Every durable state: users, connections, workflows, runs and node results | `backend/src/database/` |
| Redis | Queue of the runs waiting for a runner, nothing else | `backend/src/queue/` |
| Web client | Accounts, services, the workflow builder, the workflows | `frontend/` |
| Mobile client | Accounts, workflows: list, enable, disable, run | `mobile/` |

The clients hold no business rule: they read the catalogue from
`/about.json` and send what the user built, the server validates everything.
The server and the runners are the same code and the same Docker image,
started with two entry points (see @ref workflow_runners).

## 2. The workflow model

A workflow belongs to one user and is a graph of **nodes** joined by
**edges**:

| Node | What it does | Examples |
| ---- | ------------ | -------- |
| Action, exactly one, the start | Detects an event in a service and publishes its data | `github.issue_opened`, `debug.manual` |
| Condition, at most one | Publishes a boolean `result` that chooses the `true` or the `false` edge | `logic.contains`, `logic.equals` |
| REAction, any number | Performs an effect in a service and publishes its result | `discord.send_message`, `github.create_comment` |

Each node type is a class implementing `NodeType`, registered by its service
module at startup (`backend/src/nodes/`, see HOWTOCONTRIBUTE.md). The
catalogue of `/about.json`, the validation and the execution all read the
same registry.

**Shape of the graph**, checked when the workflow is saved
(`WorkflowStructureValidator`): one Action, no cycle, no node unreachable
from the Action, and a condition has exactly one `true` and one `false`
edge whose branches never merge. Every other node has at most one next node:
a run follows one path, from the Action to the end of one branch.

The subject leaves some cases to the group. Our Decision :

| Case | Decision | Answer of the API |
| ---- | -------- | ----------------- |
| A branch of a condition without any node | Invalid: a condition needs one node on each branch | 400 `Condition must have exactly two branches` |
| A workflow with only its Action | Can be saved, to build it in several steps, but cannot be enabled | 400 on enable: `A workflow needs at least one REAction to be enabled` |
| A workflow without a condition, or with a single REAction | Valid | 201 |
| Number of REActions | No maximum: a chain or a branch can hold any number. A branch of 4 REActions was run on 2026-12-13. | 201, run `succeeded` |
| A second condition | Invalid | 400 `Workflow cannot have more than one condition` |
| A cycle, or two branches meeting again | Invalid: every node except the Action has exactly one incoming edge | 400 |
| A key path to a key the node does not declare, or to a node not before it | Invalid | 400 |
| A key path with anything else than node and key names (`{{ a + 1 }}`, `{{ __proto__.x }}`) | Invalid: key paths are never evaluated | 400 `Invalid key path` |

**Data between nodes**: a parameter can contain a key path,
`{{trigger.title}}`, replaced by the output of an earlier node of the same
run when the node is reached. Only the keys a node declares in
`outputKeys` can be referenced, which is checked when the workflow is saved
(see @ref key_paths).

**Life of a workflow**: it is created disabled. Enabling it checks every
node configuration again; from then on its hooks run. Its graph can only be
changed while it is disabled, so a run never sees a graph changing under it.

## 3. A run, from the event to the last node

1. **Detection.** Every `POLL_INTERVAL_MS`, the hooks ask the Action of each
   enabled workflow for its recent events, and keep the ones not seen before
   (see @ref hooks). A `debug.manual` Action is started by
   `POST /workflows/:id/runs` instead.
2. **Recording.** For each new event, the server inserts a run `queued` in
   PostgreSQL, with the event, then puts its id in the Redis queue.
3. **Execution.** A runner takes the id, marks the run `running`, and walks
   the nodes from the Action. For each node it records a node result
   `running` with its input, executes it, then records its output and
   `succeeded`. A condition chooses the next edge with its `result`.
4. **End.** When the path has no next node, the run is `succeeded`.

The request or the hook that started the run never waits for its execution.

## 4. Failure semantics

| What fails | What happens | Where it is seen |
| ---------- | ------------ | ---------------- |
| A node throws: third party error, timeout, invalid value | The node result is `failed` with the message, the run stops and is `failed`. The nodes already executed are not undone. | `GET /workflows/:id/runs/:runId`: every node with its input, output or error |
| A key path points to a value missing at run time | The node fails with `MissingKeyPathValueError`, and the run fails as above. The run never continues with an empty value. | Same |
| A third party does not answer | Each HTTP call is cut after 10 s, then the node fails | @ref outgoing_calls |
| A user token can no longer be refreshed | The connection is marked `reconnectRequired`, the node fails | Services page of the web client |
| The runner dies during a run | BullMQ delivers the run again after its lock expires (about a minute). The new runner skips the nodes already `succeeded` and reuses their output, executes again the node that was `running`, and finishes the run. A run already `succeeded` or `failed` is never executed again. | Run history: one result per node |
| No runner is started | The runs stay `queued` in Redis and in PostgreSQL, and start when a runner comes | `GET /health`: `runners` down, `queue` shows the runs waiting |
| Redis is unreachable when a run starts | The run stays recorded as `queued`. The server puts every run still queued after one minute back in the queue. | Run history, server logs |
| The server restarts | The hooks start again. The events already seen are in PostgreSQL, so none starts a second run. | |

**What is not guaranteed yet.** A node that was `running` when its runner
died is executed again: a REAction can then perform its effect twice, for
example post the same message. A failed run is not retried. Retries with
growing delays, idempotent REActions and replay of failed runs are
ENG-RETRY, planned for the final product (see @ref additional_features).

## 5. Persistence model

PostgreSQL 17 through TypeORM, the schema is created and changed by
migrations applied when the server starts (see @ref persistence_selection).

| Table | Content | Key relations |
| ----- | ------- | ------------- |
| `users` | Email, bcrypt password hash, verification date | |
| `email_verification_tokens` | Hash of the verification token, expiry | user |
| `external_identities` | Identity of the user at an external login provider (Google, planned for the final product) | user, unique (provider, provider user id) |
| `service_subscriptions` | A connected service: access and refresh tokens encrypted with AES-256-GCM, expiry, `reconnect_required` | user, unique (user, service) |
| `oauth_states` | Hash of the state of a connection in progress, client surface (`web` or `mobile`), PKCE verifier, expiry | user |
| `oauth_tickets` | Hash of a single-use 60-second start ticket handing a mobile OAuth request to the system browser, expiry | user |
| `workflows` | Name, enabled | user |
| `nodes` | Kind, service, operation, configuration (`jsonb`), position | workflow, unique (workflow, name) |
| `edges` | Source and target nodes, branch `true`, `false` or none | workflow, unique (source, target) |
| `polling_states` | Ids of the events already seen by an Action node, last poll | node |
| `runs` | Status, triggering event (`jsonb`), creation, start and end | workflow, index (workflow, creation, id) for the history |
| `node_results` | Status, input, output (`jsonb`), error, start and end of one node in one run | run, node, unique (run, node) |

Deleting a user deletes everything that belongs to them, and deleting a
workflow deletes its nodes, edges, runs and node results (foreign keys with
`ON DELETE CASCADE`).

Secrets are never stored in clear: passwords are bcrypt hashes, the email
verification and OAuth state tokens are stored as hashes, and the third
party tokens are encrypted with a key that is outside the database (see
@ref token_encryption).

## 6. Security boundaries

- Every route except the account creation, the login, the email
  verification, the mobile OAuth start handoff, the OAuth callback,
  `/about.json` and `/health` requires a
  JWT, and every query is filtered by the user of the token: a workflow of
  another user answers 404.
- The OAuth callback is bound to the browser that started the connection
  (state cookie) and uses PKCE where the provider supports it (see
  @ref oauth_lifecycle).
- A key path inserts data only, it is never evaluated (see @ref key_paths).
- Outgoing calls always have a timeout (see @ref outgoing_calls).
