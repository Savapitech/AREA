# Health checks (SYS-HEALTH) {#health_checks}

[TOC]

`GET /health` tells which dependency of the product is failing. It needs no
authentication, so Docker Compose, an orchestrator or a monitoring tool can
call it, and it is described in the OpenAPI document.

## 1. What is checked

| Check | Required | How | Down when |
| ----- | :------: | --- | --------- |
| `database` | yes | `SELECT 1` on PostgreSQL | The query fails or takes more than 800 ms |
| `queue` | yes | Count of the runs waiting in Redis (BullMQ) | Redis does not answer in 800 ms |
| `hooks` | yes | State of the scheduler that checks the Actions | It is stopped, or did not check the Actions for 3 intervals (`POLL_INTERVAL_MS`) |
| `runners` | no | Count of the runners connected to the queue | No runner is connected |
| `oauth_<service>` | no | `HEAD` on the token endpoint of each OAuth identity provider configured | No HTTP answer in 800 ms. Any status, even 404, proves the provider answers |
| `oauth_<service>` of a provider without credentials | no | Not reached: shown with the detail `not configured on the server` | Always down, so a missing configuration is visible |

The hooks run in the server: they detect the Actions and queue the runs, the
runners execute them (see @ref workflow_runners). `hooks`, `queue` and
`runners` together are what makes a workflow start without a client open.

| Answer | `status` | HTTP |
| ------ | -------- | ---- |
| Every check is up | `ok` | 200 |
| An optional check is down | `degraded` | 200 |
| A required check is down | `down` | 503 |

**Why the runners and the providers are optional.** Without a runner, the
runs wait in the queue and are executed when one comes back: nothing is lost
(see @ref workflow_runners). An identity provider that does not answer only
blocks the connections to that service. Marking them required would also
lock Docker Compose: the runners start once the server is healthy, so a
server that needs a runner to be healthy would never be.

## 2. Bounded answer

The checks run at the same time, and each one is cut after 800 ms
(`CHECK_TIMEOUT_MS` in `backend/src/health/health.service.ts`). The answer
comes in about 800 ms in the worst case, when a dependency accepts the
connection and never answers. A stopped dependency refuses the connection
and is reported at once.

The providers are asked at most once every 30 seconds
(`PROVIDER_CACHE_MS`). Docker Compose calls `/health` every 5 seconds, and
this keeps the product from sending requests to GitHub and Discord at that
pace.

## 3. Nothing secret in the answer

A check that fails is described by `no answer in 800 ms`, `unreachable`, or a
message of our own (`no runner is connected`). The error raised by a driver
is never returned: it can contain a host, a user or a connection string. The
answer only names the dependency, its state and the duration of the check.

## 4. Evidence

Each acceptance criterion of SYS-HEALTH, and how to observe it. The commands
assume the product started with `make up`.

| Criterion | How to observe it |
| --------- | ----------------- |
| Machine readable endpoint reporting each dependency: database, identity providers, what runs the hooks | `curl -s localhost:3000/health \| jq`: one entry per check of section 1 |
| A required dependency failure makes the answer failing | `docker compose stop postgres`, then `curl -i localhost:3000/health`: HTTP 503 and `"status":"down"` |
| The evaluator stops the database and sees it identified | Same command: the `database` entry is `down`, the others stay `up` |
| The endpoint answers within one second when a dependency is unreachable | `docker compose pause redis`, then `curl -s -o /dev/null -w '%{time_total}\n' localhost:3000/health`: about 0.8 s, `queue` is `no answer in 800 ms`. `docker compose unpause redis` after |
| No secret, connection string or stack trace | The answers above, and the test `never shows the error of a dependency`, which makes the database fail with a connection string in its error |

Observed on 2026-12-13, with the server and one runner:

| Scenario | HTTP | Time | What the answer says |
| -------- | ---- | ---- | -------------------- |
| Everything running | 200 | 5 ms | `ok`, `runners` is `1 connected` |
| No runner started | 200 | 270 ms | `degraded`, `runners` is `no runner is connected` |
| PostgreSQL stopped | 503 | 6 ms | `down`, `database` is `unreachable` |
| PostgreSQL paused | 503 | 804 ms | `down`, `database` is `no answer in 800 ms` |
| Redis paused | 503 | 804 ms | `down`, `queue` and `runners` are `no answer in 800 ms` |

The unit tests are in `backend/src/health/health.service.spec.ts`.

## 5. Limits

- The answer says whether a dependency answers, not whether it is fast: a
  database answering in 700 ms is reported `up`.
- `runners` counts the runners connected to Redis, not whether they make
  progress: a runner stuck in a run is still counted.
- The providers are checked on their token endpoint only. A provider that
  answers there but refuses the logins is reported `up`.
- The result of a provider can be 30 seconds old.
