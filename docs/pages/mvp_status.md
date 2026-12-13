# State of the project at the MVP {#mvp_status}

[TOC]

This page is the review of the project at the Minimum Viable Product, on
2026-12-14: what the milestone asked, what is delivered, how many points of
additional features can be observed, and how the work compares with the
plan. It was written on 2026-12-13, from the repository and the issues of
GitHub.

**Short answer.** Every deliverable of the MVP is there. The product starts
with two commands, runs a workflow from its Action to its REActions in
separate runners, and shows **10 points of additional features out of 20**,
when 7 were required. The plan held: the 6 days of sprint 1 that ended in
sprint 2 were caught up without removing anything, and two features of
sprints 3 and 4 were delivered early.

## 1. What the milestone asked

The deliverables are those of @ref project_organization.

| Deliverable | State | Where to see it |
| ----------- | ----- | --------------- |
| A deployable product | Done | `make setup`, then `make up`, starts the 7 containers. Tested on 2026-12-13 from a fresh clone with no configuration: every container healthy, account created, email verified, login. See the [README](https://github.com/Savapitech/AREA#readme). |
| A workflow running end to end: Action, condition, two REActions | Done, demo to rehearse | Every node of the demo exists: `github.issue_opened`, `logic.contains` on the title, `discord.send_message` and `github.create_comment`. The run was checked against a simulated GitHub API; the demo with the real accounts is [#116](https://github.com/Savapitech/AREA/issues/116). |
| First technical documentation | Done | This website: @ref architecture, @ref workflow_runners, @ref hooks, @ref oauth_lifecycle, @ref services, and the selection pages |
| Updated plan | Done | @ref plan_changes |
| Progress on a third of the feature points | Done, 10 of 20 | Section 3 |

## 2. What the product does

### Server

- **Accounts.** Registration with email confirmation, login with a JWT valid
  for one hour, the same answer time for a known and an unknown email.
- **Services.** OAuth 2.0 connection to GitHub and Discord, tokens encrypted
  at rest, refreshed, and revoked at the provider on disconnection. A service
  without credentials on the server is shown as not configured.
- **Workflows.** An API that validates a workflow when it is saved: its
  structure, its nodes against the catalogue, and its key paths.
- **Execution.** Actions detected by polling, runs queued in Redis and
  executed by separate runners, the result of every node saved, a run
  resumed after a runner crash, the history of the runs.
- **Operation.** `/about.json`, `/health`, the OpenAPI description at
  `/api/docs`, backups every hour.

### Catalogue

| Service | Actions | Conditions | REActions |
| ------- | ------- | ---------- | --------- |
| GitHub | Issue opened, pull request opened, release published | | Create an issue, comment, create a release, add a reaction |
| Discord | Message with a keyword | | Send a message |
| Logic | | Equals, contains | |
| Debug | Started by hand | | Echo, wait |
| **Total** | **5** | **2** | **7** |

### Clients

| Client | What it does |
| ------ | ------------ |
| Web | Registration, email confirmation, login, services page, list of the workflows, builder on a canvas with the forms of the catalogue, the key path picker and the errors of validation |
| Mobile | Registration, email confirmation, login, token in the secure storage of the phone, list of the workflows. Builds for Android and iOS on every contribution. |

### Quality

| Check | Result on 2026-12-13 |
| ----- | -------------------- |
| Server tests | 368 passing |
| Web tests | 22 passing |
| Mobile tests | 5 passing, analysis without warnings |
| Checks required on `main` | 11: commit messages, builds of the server, web, Android and iOS, lint and tests of both clients, OpenAPI contract, Docker Compose start, Gitleaks, Trivy |
| Documentation | Built on every contribution, fails on any warning |

## 3. Additional features

The catalogue asks at least 8 points for four members. We selected 20, and
the MVP asks to show progress on a third of them, 7. We show 10, each with an
evidence page that lists the acceptance criteria of the catalogue and how to
observe them.

| Feature | Points | Owner | State | Evidence |
| ------- | -----: | ----- | ----- | -------- |
| ENG-ASYNC, asynchronous execution | 3 | Savinien | Delivered | @ref workflow_runners_evidence |
| SEC-CRYPTO, encryption at rest | 2 | Titouan | Delivered | @ref security_evidence, @ref token_encryption |
| SYS-BACKUP, backup and restore | 2 | Titouan | Delivered, ahead of sprint 4 | @ref backups |
| SYS-HEALTH, health checks | 1 | Titouan | Delivered, ahead of sprint 3 | @ref health_checks |
| SYS-SECRETS, secrets management | 1 | Arthur | Delivered | @ref secrets |
| SEC-DEPS, dependency scanning | 1 | Arthur | Delivered | @ref security_evidence, @ref dependency_scanning_selection |
| **Delivered at the MVP** | **10** | | | |
| ENG-RETRY, retries and idempotency | 2 | Savinien | Sprint 4 | |
| SYS-OBS, observability | 3 | Enzo | Sprint 4 | |
| SYS-RELEASE, release automation | 2 | Enzo | Sprint 5 | |
| SYS-K8S, container orchestration | 3 | Arthur | Sprint 6 | |
| **Left for the final product** | **10** | | | |

| Owner | Delivered | Left | Total |
| ----- | --------: | ---: | ----: |
| Savinien | 3 | 2 | 5 |
| Titouan | 5 | 0 | 5 |
| Arthur | 2 | 3 | 5 |
| Enzo | 0 | 5 | 5 |

Enzo has no point yet because SYS-OBS and SYS-RELEASE were planned after the
MVP from the start: his work of the first two sprints was the web client, its
builder and the tests (see @ref task_breakdown).

**Two findings while gathering the evidence.** The Gitleaks job of the
continuous integration reported no leak without scanning anything, and Trivy
had never blocked a contribution. Both were fixed or demonstrated on
2026-12-13 (see @ref secrets and @ref security_evidence).

## 4. Did we follow the plan

| Measure | Plan | Done |
| ------- | ---- | ---- |
| Tasks of sprints 1 and 2 | 32 tasks, 44.5 days | 29 closed. The 3 left are the architecture page, finished and in review, the demo and its rehearsal, planned for the day of the MVP. |
| End of sprint 1, 2026-12-06 | 16 days of work | 10 days. The other 6 ended on 7 and 8 December, see @ref plan_changes |
| End of sprint 2, 2026-12-13 | 27 days of work, plus the 6 late ones | All finished on time |
| Issues of the MVP milestone | | 82 closed, 4 open: the 3 above and the legal review ([#214](https://github.com/Savapitech/AREA/issues/214)), answered by @ref legal |
| Points at the MVP | 7 | 10 |
| Tasks of the final product already done | | 6: SYS-HEALTH, SYS-BACKUP and its documentation, the README, the contribution guide, the mobile list of the workflows |

**What changed and why** is in @ref plan_changes: the queue (BullMQ), the
dependency scanner (Trivy), the machines of the continuous integration, the
Android and iOS builds, and the two features delivered early.

## 5. Known limits at the MVP

| Limit | Effect | When it is handled |
| ----- | ------ | ------------------ |
| Each deployment needs its own GitHub and Discord applications | Without their credentials in `backend/.env`, those services show "not configured" | By design; documented in the README |
| Actions are detected by polling | Up to one minute between an event and its run (`POLL_INTERVAL_MS`) | Accepted, see @ref hooks |
| No retry of a failed node | A transient error of GitHub or Discord fails the run | ENG-RETRY, sprint 4 |
| Only two real services | | Google, Gmail, Notion, Todoist, Telegram and Reachy Mini in sprint 3, Google Calendar in sprint 4, Spotify in sprint 5 |
| The mobile client has no services page and no run history yet | Services are connected on the web | Services in sprint 3, run history in sprint 4. Creating a workflow stays on the web in the plan. |
| No account deletion or data export, no license for AREA | See @ref legal | Before the final product |

## 6. Conclusion

The MVP is delivered complete and on time. The base of the product is in
place: accounts, OAuth connections, a validated workflow model, an execution
engine separated from the API, and two clients that build on every
contribution. Half of the additional features can already be observed, with
their evidence.

The risk now is the final product. Ten points remain, among them SYS-K8S,
which comes in sprint 6 and needs SYS-RELEASE first, and the catalogue has to
grow from two real services to ten. Sprints 3 and 4 have more room
than planned, since SYS-HEALTH and SYS-BACKUP are done: that time goes to the
new services and to ENG-RETRY.
