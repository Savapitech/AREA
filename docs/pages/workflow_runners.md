# Workflow execution in runners {#workflow_runners}

[TOC]

| Status | Date |
| ------ | ---- |
| Accepted | 2026-11-29 |

**Short answer.** The application server does not execute workflows. When a
hook detects an Action, the server records a run and puts it in a queue.
Separate processes, the **runners**, take runs from the queue and walk their
nodes. The API keeps answering the clients whatever the workflows are doing, and
the execution capacity grows by adding runners, without touching the API.

## 1. Context

A workflow run is the slowest and least predictable work of the product. It
calls third party services that may answer in seconds or not at all, it
transforms their data between nodes, and it runs at moments chosen by the
hooks, not by the users: many workflows can start at the same time.

In @ref backend_selection, the hooks run inside the NestJS process that serves
the API. If the workflows they start also ran there, every run would share with
the API:

- **the event loop.** Node.js waits on many HTTP calls at once without effort,
  but any CPU work done by a run (parsing and mapping large payloads, and later
  any heavier node) delays every API request queued behind it;
- **the memory and the database connections.** Payloads of many runs are held
  at the same time, and runs and API requests draw from the same connection
  pool;
- **the failures.** A run that crashes or exhausts the memory takes the API
  down with it;
- **the deployments.** Restarting the API to ship a fix interrupts the runs in
  progress.

The users would see it as a slow or unavailable product exactly when their
automations are busy, which is when they look at it.

## 2. Decision

- The API and the hooks stay in the NestJS server. A hook that detects an
  Action records a run in PostgreSQL, with its state, and enqueues its
  identifier. It does not execute it.
- The runners are separate processes started from the **same NestJS code
  base**, with another entry point: a standalone NestJS application
  (`NestFactory.createApplicationContext`) that loads the workflow engine and
  the Service modules, but no HTTP server. The node implementations, the
  Service connectors and the persistence code are written once.
- A runner takes a run from the queue, executes its nodes in order, writes each
  node result and the final state to PostgreSQL, and acknowledges the run only
  then. A run whose runner dies is delivered again to another one.
- The number of runners and the number of runs each one executes at once are
  configuration, not code.

The queue is BullMQ on Redis, measured against pg-boss in @ref queue_selection.

A runner starts with the Action of the workflow, then executes the nodes one
after the other. Each node can read the values of the nodes before it. After
the condition, only the branch of its result is followed.

When a node fails, the run stops and is recorded as failed. The nodes already
executed are not undone, and the next ones are not executed.

Each executed node has one row in `node_results`: its status, the
configuration it ran with once the key paths are replaced, its output or its
error, and when it started and finished. A node of the branch not taken has no
row. The configuration is stored as it is, so a node must never take a secret
in its configuration: tokens come from the OAuth connections or the
environment.

When a runner dies in the middle of a run, the run is delivered again and goes
on where it stopped. The nodes that succeeded are not executed again, their
recorded outputs are used. The node that was running is executed again, as
nothing tells whether its effect happened: this node may have its effect twice,
which ENG-RETRY addresses.

The owner of a workflow reads its runs with `GET /workflows/{id}/runs`, newest
first, a page at a time, and one run with what each node received and returned
with `GET /workflows/{id}/runs/{runId}`. A workflow whose Action is
`debug.manual` is started with `POST /workflows/{id}/runs`, at most 10 runs
waiting at once.

## 3. Scaling

Runners hold no state of their own: everything is in the queue and in
PostgreSQL. Adding capacity is starting more of them.

| Deployment | How capacity is added |
| ---------- | --------------------- |
| Docker Compose | `docker compose up --scale runner=4`, or `RUNNER_REPLICAS=4` in the environment of Compose |
| Kubernetes, pool of runners | A Deployment of runners, its replica count driven by the length of the queue (KEDA or a custom metric of the Horizontal Pod Autoscaler) |
| Kubernetes, one Job per run | Each run is a Kubernetes Job: full isolation of memory and failures between runs, at the cost of starting a pod for every run |

The pool of runners is the default: a run starts as soon as a runner is free,
with no pod to schedule. A Job per run remains possible for nodes that need
strong isolation, because a runner and a Job execute the same entry point.

The API scales on its own, by the number of client requests, and the runners
by the number of runs. Neither has to be sized for the peak of the other.

Two settings give the capacity, which is their product:

| Setting | Where | Default | Meaning |
| ------- | ----- | ------: | ------- |
| `RUNNER_CONCURRENCY` | `backend/.env` | 10 | Runs that one runner executes at once |
| `RUNNER_REPLICAS` | `.env` next to `docker-compose.yml` | 1 | Runners started by Compose, replaced by `--scale` when it is given |

A run spends most of its time waiting for third parties, so a runner executes
several of them without needing more CPU: raise `RUNNER_CONCURRENCY` first.
Each process opens up to 10 connections to PostgreSQL, which accepts 100 by
default: past 8 runners next to one API, raise `max_connections` too.

A runner that is stopped takes no new run and finishes the ones in progress.
Compose leaves it one minute for that, then kills it, and its runs are delivered
again to another runner.

## 4. Alternatives considered

| Alternative | Why it was rejected for this project |
| ----------- | ------------------------------------ |
| Execute the run in the server process, right after the hook detects it | Every point of section 1: the API shares its event loop, memory, connections, failures and deployments with the runs. |
| Worker threads inside the server process | The CPU work leaves the event loop, but the memory, the failures and the deployments are still shared, and capacity can only grow by growing the API. |
| One service per Service connector (microservices) | Many deployables for four members, a network hop between the nodes of one run, and no need for it: the load is per run, not per connector. |
| Serverless functions per node | A platform dependency the subject does not ask for, and Docker Compose must run the whole product locally. |

## 5. Consequences

**What we gain.**

- The API latency no longer depends on the workflows in progress.
- A run that fails or crashes affects its runner only. The run is retried on
  another runner, and the API is untouched.
- Deploying the API does not interrupt runs, and runners can be restarted
  without losing the runs waiting in the queue.
- Capacity is a number in the configuration, for Compose and for Kubernetes.

**What it costs.**

- One more component to run, the queue, and one more process type to deploy
  and monitor.
- A run may be delivered more than once (after a runner crash, for instance).
  Side-effecting REActions must therefore be idempotent, which is the subject
  of retries and idempotency in the catalogue.
- A run is no longer a single call stack: following it means reading its state
  and node results in the database, which the run records must make easy.
- A small delay between the detection and the start of the run: the time to go
  through the queue.

**Link with the catalogue.** This decision is the base of ENG-ASYNC (execution
outside the request, a justified broker or job queue, a worker that can be
stopped and restarted without losing work, capacity through configuration) and
makes ENG-RETRY and SYS-K8S (several replicas, one deleted while the product
keeps answering) easier to deliver.

## 6. Evidence (ENG-ASYNC) {#workflow_runners_evidence}

Each acceptance criterion of ENG-ASYNC, and how to observe it. The measures
were taken on 2026-12-13 with the server and one runner, on a workflow
`debug.manual` → `debug.wait` (5 seconds), which stands for a slow partner.
The same commands work on the product started with `make up`, with
`docker compose stop runner` and `docker compose start runner` to stop and
restart the runner.

| Criterion | Evidence |
| --------- | -------- |
| The execution continues outside the request that triggered it, which answers before the work is finished | `POST /workflows/:id/runs` answered **201 in 11 ms**. The run was `running` 2 s later and `succeeded` 6 s later, long after the answer. |
| An existing broker carries the pending work, and the choice is justified | BullMQ on Redis, measured against pg-boss in @ref queue_selection. |
| A worker separate from the server can be stopped, work queued, then restarted without losing it | Runner stopped (SIGTERM), 4 runs started: all `queued` 8 s later, and `GET /health` said `4 runs waiting`, `no runner is connected`. Runner started again: the 4 runs `succeeded` in 12 s, each with exactly 2 node results, so each executed once. |
| Third party waits are bounded by documented timeouts | 10 s for every HTTP call, 5 s to put a run in Redis, 10 s to get a database connection (see @ref outgoing_calls). |
| Worker capacity changes through configuration | 4 runs of 5 s: done in **10 s** with `RUNNER_CONCURRENCY=2`, in **5 s** with `RUNNER_CONCURRENCY=4`, same code. `RUNNER_REPLICAS` in `.env` sets the number of runners (section 3). |

Two more behaviors, observed while building the runners:

- **A runner killed in the middle of a run** (`kill -9` during `debug.wait`):
  BullMQ delivered the run again to another runner about one minute later.
  The nodes already succeeded were not executed again, the interrupted one
  was, and the run succeeded with one result per node (see the failure
  semantics in @ref architecture).
- **Redis unreachable when a run starts**: the run is recorded as `queued`
  in PostgreSQL anyway, and the server puts every run still queued after one
  minute back in the queue (`RunsService.requeueStale`). The answer to the
  client does not wait for Redis more than 5 s.

Not measured yet: the latency of the API under a load of runs doing CPU work,
compared with runs executed inside the server.
