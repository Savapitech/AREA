# Job queue selection {#queue_selection}

[TOC]

The runners take the workflow runs from a queue (see @ref workflow_runners).
ENG-ASYNC asks for an existing broker or job queue, and for its choice to be
justified. This page compares the two candidates on the same scenarios and
gives the choice. Every number comes from `pocs/queue/`, reproduced with one
command (see @ref queue_selection_evidence).

**Short answer.** The queue is **BullMQ**, on **Redis**. Both candidates lost
no work in any scenario, but BullMQ behaves correctly with its default
settings, while pg-boss needed four settings changed to drain a backlog, notice
new jobs and give back the jobs of a dead runner in a reasonable time.

## 1. Technologies considered

| Technology | Where the queue lives | NestJS module |
| ---------- | --------------------- | ------------- |
| **BullMQ 6** | Redis | Official, `@nestjs/bullmq` |
| pg-boss 12 | Tables of the PostgreSQL the product already uses | None |

Both are libraries: the API puts a run in the queue, and runners on any
machine that reaches the queue take the runs when they are free. They decide
which runner gets a run, keep the runs while no runner is up, and give back
the run of a runner that died.

## 2. Criteria

Scores go from 1 (blocking) to 5 (best measured). The weighted score is the
sum of weight × score, divided by 5.

| Criterion | Weight | How it is evaluated |
| --------- | -----: | ------------------- |
| Reliability | 30 | No run lost when a runner is stopped, killed in the middle of a run, or when the queue itself is killed. |
| Default behavior | 20 | What must be changed from the defaults to get the reliability and speed below. Every setting changed is one more way to get it wrong. |
| Integration with NestJS | 15 | Official module, and how the runner entry point consumes the queue. |
| Operations | 15 | Services to run, back up and monitor. |
| Security | 10 | What protects the queue and what it holds. |
| Speed | 10 | Throughput and delay between enqueue and start. AREA runs a few workflows per minute, hence the low weight. |

## 3. Comparison performed

The workers are separate processes, like the runners. Each job writes a row to
PostgreSQL when it starts: a lost job has no row, a job run twice has two. Both
queues were set to give back the jobs of a dead worker after about 10 s.

| Scenario | BullMQ | pg-boss |
| -------- | ------ | ------- |
| Worker stopped, 100 jobs queued, worker restarted | 0 lost | 0 lost |
| Worker killed (SIGKILL) in the middle of its jobs | 0 lost, 5 run twice | 0 lost, 5 run twice |
| Delay before the jobs of the killed worker run again | 10.1 s | 12.5 s |
| 400 jobs of 50 ms, one worker, then two | 4.7 s, then 2.4 s | 5.1 s, then 2.6 s |
| 10 000 empty jobs | 20 200 jobs/s | 13 700 jobs/s |
| Delay between enqueue and start, idle worker | 2 ms | 9 ms |
| Queue killed (SIGKILL) after 1000 jobs were queued | 1000 kept | 1000 kept |

The 5 jobs run twice are the ones in progress when the worker was killed: both
queues deliver **at least once**, so REActions with side effects must be
idempotent (ENG-RETRY).

**Settings that had to change.**

| | BullMQ | pg-boss |
| - | ------ | ------- |
| Backlog | Defaults | By default a worker fetches once per poll, every 2 s, even with jobs waiting: 5 slots ran 21 jobs of 50 ms in 30 s. Batches with `burstWhenBatchFull` were needed. |
| New job noticed | Defaults | Polling every 2 s by default. LISTEN/NOTIFY must be enabled on the instance and on the queue. |
| Dead worker | Lock shortened from 30 s to 10 s for the test only | No detection by default: the job waits its 15 min expiration. Heartbeats must be enabled. |
| Job given back to an idle worker | Defaults | With NOTIFY, an idle worker polls every 30 s and a job given back sends no NOTIFY: 34.6 s measured before lowering it. |

## 4. Scores

| Criterion | Weight | BullMQ | pg-boss |
| --------- | -----: | -----: | ------: |
| Reliability | 30 | 5 | 5 |
| Default behavior | 20 | 5 | 2 |
| Integration with NestJS | 15 | 5 | 3 |
| Operations | 15 | 3 | 5 |
| Security | 10 | 4 | 5 |
| Speed | 10 | 5 | 4 |
| **Weighted score** | 100 | **92** | **80** |

- **Reliability.** Same result on every scenario: 5 for both.
- **Default behavior.** pg-boss is reliable once configured, but four settings
  away from it. A wrong value does not fail: it makes runs wait seconds or
  minutes.
- **Integration.** `@nestjs/bullmq` gives the producer to the API and the
  processor to the runner entry point. pg-boss would need our own wrapper.
- **Operations.** BullMQ adds Redis: one more service, with its own
  persistence and health check. The group plans Redis for other needs of the
  product too, so it is not a cost of the queue alone.
- **Security.** Redis has no password by default. It is run with a password,
  reachable only on the internal network, with no eviction of keys
  (`noeviction`) and the append only file. A job carries the identifier of a
  run, never a token or a payload of a third party.
- **Speed.** BullMQ is faster, without effect at the load of AREA.

## 5. Final choice

**BullMQ on Redis.** The API adds a job with the identifier of the run, the
runners process the queue with a concurrency read from the configuration, and
a run whose runner dies is given back after its lock expires (30 s by
default). Redis runs with the settings of section 4. Retries and idempotency
(ENG-RETRY) do not rely on the retries of BullMQ, as the catalogue requires
them to work without a broker.

## 6. Practical evidence {#queue_selection_evidence}

```sh
cd pocs/queue && ./run.sh
```

It needs Docker only, starts PostgreSQL and Redis, runs the scenarios in a
Node container and writes `pocs/queue/results.md`. The settings of each queue
are explained in `pocs/queue/README.md`. Measured on 2026-12-07 on an arm64
machine with 12 CPUs.

## 7. Exploration by member

| Member | Work |
| ------ | ---- |
| Savinien | Both prototypes, the scenarios, this page (issue #62) |
