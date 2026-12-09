# Timeouts of the outgoing calls {#outgoing_calls}

[TOC]

Every call that leaves the server or a runner has a timeout. Without one, a
third party that stops answering would keep a request of a client open, or
occupy a runner for as long as it stays silent.

## 1. Timeouts

| Call | Timeout | When it expires |
| ---- | ------- | --------------- |
| OAuth 2.0 code exchange and token refresh | 10 s in total | The caller receives a 502. The connection of the user is kept. |
| OAuth 2.0 token revocation | 10 s in total | A warning is logged. The connection is already deleted on our side. |
| GitHub API | 10 s in total | The call fails with a `TimeoutError`, left to its caller. |
| Verification email (SMTP) | 10 s to connect and be greeted, then 30 s without any answer | The registration fails with a 503 and the account is removed, so the user can try again. |
| PostgreSQL | 10 s to get a connection, new or from the pool | The query fails. At startup, the connection is tried again. |
| Redis, when a run is queued | 5 s | The run stays recorded as queued, and the server puts it in the queue once Redis answers again (see @ref workflow_runners). |

A third party API normally answers in less than a second: 10 s leaves a large
margin for a slow answer, and stays short for a client that waits.

For the calls over HTTP, the timeout covers the whole call, including the
reading of the answer: a server that sends its answer without ever finishing it
is cut too. PostgreSQL queries themselves have no limit, only the wait for a
connection has one.

## 2. Adding a call to a third party

Use `thirdPartyFetch()` (`backend/src/common/third-party-fetch.ts`) instead of
`fetch()`. It takes the same parameters and always sets the timeout.

The lint refuses a direct `fetch()` in the code of the server, and the Docker
image is not built when the lint fails. A library that opens its own
connections is not covered by this rule: its timeouts must be set in its
options, and added to the table above.

## 3. A timeout is not a failure of the third party

When a call that writes something expires, we only know that the answer did not
arrive. The message may have been sent, or the comment posted. Doing the call
again can therefore do it twice: a REAction must be idempotent before it is
retried (ENG-RETRY).
