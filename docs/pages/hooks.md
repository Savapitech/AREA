# Hooks: detecting the Actions {#hooks}

[TOC]

A hook detects that an Action happened in a service, for example an issue
opened on GitHub, and starts the workflow without any client open. The
subject leaves the method open and asks to document how events are
identified, scheduled and persisted, and to never treat the same occurrence
as a new event again and again.

## 1. Decision: polling

The hooks **poll**: they ask each service for its recent events at a fixed
interval, and start a run for each event they did not see before.

| Option | Why it was not chosen for the MVP |
| ------ | --------------------------------- |
| Webhooks, the service calls us | The service must reach the server from the Internet, while the product runs on `localhost` with Docker Compose, during development and at the defense. Each service also has its own registration and signature, per repository or per bot. |
| Discord gateway, a WebSocket kept open | One connection per bot, its reconnection and its resumption to handle, for one service only. |
| Polling | Works behind a NAT and on `localhost`, the same mechanism for every service, and a missed interval is caught up at the next one. |

**What it costs.**

- **Latency**: an event is seen up to one interval after it happened, one
  minute by default.
- **Requests**: one request per enabled workflow and per interval, even when
  nothing happens. GitHub allows 5000 requests an hour per user, a
  workflow polled every minute uses 60.
- **Only the latest events**: each Action reads the first page the service
  returns, newest first (30 issues on GitHub). More events than that in one
  interval, and the oldest of them are missed.

A webhook can be added later for a service that supports it, as another way
to call the same `RunsService.enqueue()`. Nothing after the detection
changes.

## 2. Scheduling

`PollingSchedulerService` (`backend/src/hooks/`) runs in the server process:

- every `POLL_INTERVAL_MS` (60000 by default, in `backend/.env`), it reads
  the enabled workflows and calls the `poll()` method of their Action;
- the Actions are polled in parallel. An Action still being polled from the
  previous interval is skipped, so a slow service never piles up requests;
- a failing poll, an expired token or an unreachable service, is logged and
  tried again at the next interval. It does not stop the other workflows.

Polling happens without any client: the scheduler starts with the server.
`GET /health` reports it as `hooks`, down when it did not poll for three
intervals (see @ref health_checks).

## 3. Identifying an event

Each Action returns its events with an `id` that is stable and unique in the
service, for example the identifier GitHub gives an issue, or a Discord
message id. The same issue polled ten times keeps the same `id`.

`PollingStateService` keeps, for each Action node, the ids already seen:

1. **First poll of a node**: every event returned is recorded as seen, and
   no run starts. Enabling a workflow does not replay the past of the
   repository.
2. **Next polls**: the events whose id is not recorded are new. A run is
   queued for each, then their ids are recorded.
3. An id is recorded only once its run is queued. If queuing fails, the
   event is new again at the next poll and gets its run then.

## 4. Persistence

The ids seen are in PostgreSQL, table `polling_states`, one row per Action
node: `seen_event_ids` (`jsonb`) and `last_polled_at`.

- They survive a restart of the server: an event seen before the restart
  never starts a second run.
- The 1000 most recent ids are kept per node, far more than the 30 events a
  poll returns, so an old event never comes back as new.
- Deleting the workflow, or changing its graph, deletes its nodes and their
  polling state: the next poll is a first poll again.

## 5. Evidence

| Claim | How to observe it |
| ----- | ----------------- |
| Hooks run without a client | Enable a workflow `github.issue_opened`, close every client, open an issue: a run appears in its history |
| The same occurrence is not a new event again | Wait several intervals after that issue: still one run. `polling_states` holds its id |
| Past events are not replayed | Enable a workflow on a repository with issues: no run until a new issue is opened |
| The state survives a restart | `docker compose restart backend`: still no second run for the issue |

Tests in `backend/src/hooks/`: the first poll records without starting
runs, only unseen events start a run, an event is marked seen only once its
run is queued, an Action still in flight is skipped, one failing workflow
does not block the others, and only the 1000 most recent ids are kept.

## 6. Limits

- One minute of latency by default; 10 seconds is fine for a demonstration
  (`POLL_INTERVAL_MS=10000`).
- With several servers, each one polls: the same event would be detected
  once per server. It is planned with SYS-K8S, where the server has several
  replicas.
- An event deleted then created again with a new id is a new event, which
  is what the service says it is.
