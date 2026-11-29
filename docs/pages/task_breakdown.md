# Task breakdown {#task_breakdown}

Every task of the project, from the Plan to the Final milestone: 68 tasks and
104 sub-tasks, each one a GitHub issue. Each task has an owner, a priority
(P0 needed for its milestone, P1 needed for the final product, P2 bonus), a
sprint, an estimate in days and the tasks it depends on. Sub-tasks share the
owner, priority and sprint of their parent, and their estimates add up to it.

The table is generated from `tools/planning/tasks.py`, and the issues were
created from the same data by `tools/planning/create_issues.py` through the
GitHub API (see `tools/planning/README.md`). The progress of each issue is
followed on the [project board](https://github.com/orgs/Savapitech/projects/8).

| Sprint | Dates |
| ------ | ----- |
| S1 | 30 November to 6 December |
| S2 | 7 to 13 December, MVP on 14 December |
| S3 | 14 to 20 December |
| S4 | 21 to 27 December |
| S5 | 28 December to 3 January |
| S6 | 4 to 10 January |
| S7 | 11 to 18 January, Final on 19 January |

## Tasks

| Id | Issue | Area | Task | Owner | Priority | Sprint | Dates | Days | Depends on |
| -- | ----- | ---- | ---- | ----- | -------- | ------ | ----- | ---: | ---------- |
| | | | **MVP** | | | | | | |
| T01 | [#22](https://github.com/Savapitech/AREA/issues/22) | Infra | **Repository layout: server/, web/, mobile/, deploy/, shared conventions** | Savinien | P0 | S1 | 11-30 → 12-06 | 0.5 | - |
| T02 | [#23](https://github.com/Savapitech/AREA/issues/23) | Infra | **Docker Compose of the whole stack (PostgreSQL, Redis, server, runner, web, APK build, Mailpit) with a complete .env.example** | Savinien | P0 | S1 | 11-30 → 12-06 | 1.5 | T01 |
| T02.1 | [#24](https://github.com/Savapitech/AREA/issues/24) | Infra | ↳ PostgreSQL, Redis and Mailpit services with volumes | Savinien | P0 | S1 | | 0.5 | |
| T02.2 | [#25](https://github.com/Savapitech/AREA/issues/25) | Infra | ↳ Server and runner images and services | Savinien | P0 | S1 | | 0.5 | |
| T02.3 | [#26](https://github.com/Savapitech/AREA/issues/26) | Infra | ↳ Web and APK build services, complete .env.example | Savinien | P0 | S1 | | 0.5 | |
| T03 | [#27](https://github.com/Savapitech/AREA/issues/27) | Infra | **CI on every pull request: lint, tests and build of the server, the web and the mobile clients, APK on an x86_64 runner** | Savinien | P0 | S1 | 11-30 → 12-06 | 1.5 | T01 |
| T03.1 | [#28](https://github.com/Savapitech/AREA/issues/28) | Infra | ↳ Server job: lint, tests, build | Savinien | P0 | S1 | | 0.5 | |
| T03.2 | [#29](https://github.com/Savapitech/AREA/issues/29) | Infra | ↳ Web job: lint, tests, build | Savinien | P0 | S1 | | 0.5 | |
| T03.3 | [#30](https://github.com/Savapitech/AREA/issues/30) | Infra | ↳ Mobile job: analyze, tests, APK on an x86_64 runner | Savinien | P0 | S1 | | 0.5 | |
| T04 | [#31](https://github.com/Savapitech/AREA/issues/31) | Server | **NestJS server skeleton: configuration, TypeORM migrations, Swagger with the compiler plugin** | Titouan | P0 | S1 | 11-30 → 12-06 | 1 | T01 |
| T05 | [#32](https://github.com/Savapitech/AREA/issues/32) | Server | **Data model and migrations: users, identities, service subscriptions, workflows, nodes, runs** | Titouan | P0 | S1 | 11-30 → 12-06 | 1.5 | T04 |
| T05.1 | [#33](https://github.com/Savapitech/AREA/issues/33) | Server | ↳ Users and external identities | Titouan | P0 | S1 | | 0.5 | |
| T05.2 | [#34](https://github.com/Savapitech/AREA/issues/34) | Server | ↳ Service subscriptions and delegated tokens | Titouan | P0 | S1 | | 0.5 | |
| T05.3 | [#35](https://github.com/Savapitech/AREA/issues/35) | Server | ↳ Workflows, nodes, runs and node results | Titouan | P0 | S1 | | 0.5 | |
| T06 | [#36](https://github.com/Savapitech/AREA/issues/36) | Web | **React skeleton: Vite, router, react-i18next FR/EN, TypeScript client generated from the OpenAPI, layout** | Enzo | P0 | S1 | 11-30 → 12-06 | 1 | T04 |
| T07 | [#37](https://github.com/Savapitech/AREA/issues/37) | Mobile | **Flutter skeleton: gen-l10n FR/EN, server address setting, Dart client generated from the OpenAPI, secure storage** | Arthur | P0 | S1 | 11-30 → 12-06 | 1 | T04 |
| T08 | [#38](https://github.com/Savapitech/AREA/issues/38) | Server | **Local registration with email confirmation, login with JWT, same response time for unknown emails** | Titouan | P0 | S1 | 11-30 → 12-06 | 2 | T05 |
| T08.1 | [#39](https://github.com/Savapitech/AREA/issues/39) | Server | ↳ Registration with hashed passwords | Titouan | P0 | S1 | | 0.5 | |
| T08.2 | [#40](https://github.com/Savapitech/AREA/issues/40) | Server | ↳ Email confirmation through Mailpit | Titouan | P0 | S1 | | 0.5 | |
| T08.3 | [#41](https://github.com/Savapitech/AREA/issues/41) | Server | ↳ Login with JWT and the authentication guard | Titouan | P0 | S1 | | 0.5 | |
| T08.4 | [#42](https://github.com/Savapitech/AREA/issues/42) | Server | ↳ Same response time for unknown emails, with its test | Titouan | P0 | S1 | | 0.5 | |
| T10 | [#47](https://github.com/Savapitech/AREA/issues/47) | Server | **OAuth 2.0 subscription to services (state, PKCE where supported, refresh), delegated credential lifecycle documented** | Titouan | P0 | S2 | 12-07 → 12-13 | 2 | T05 |
| T10.1 | [#48](https://github.com/Savapitech/AREA/issues/48) | Server | ↳ Authorization and callback with state and PKCE | Titouan | P0 | S2 | | 1 | |
| T10.2 | [#49](https://github.com/Savapitech/AREA/issues/49) | Server | ↳ Token refresh, and revocation on unsubscribe | Titouan | P0 | S2 | | 0.5 | |
| T10.3 | [#50](https://github.com/Savapitech/AREA/issues/50) | Server | ↳ Lifecycle of delegated credentials, documented | Titouan | P0 | S2 | | 0.5 | |
| T11 | [#51](https://github.com/Savapitech/AREA/issues/51) | Server | **Node interface (validate, execute, declared keys), registry at start-up, service discovery endpoint about.json** | Savinien | P0 | S1 | 11-30 → 12-06 | 1.5 | T05 |
| T11.1 | [#52](https://github.com/Savapitech/AREA/issues/52) | Server | ↳ Node interface: validate, execute, declared keys | Savinien | P0 | S1 | | 0.5 | |
| T11.2 | [#53](https://github.com/Savapitech/AREA/issues/53) | Server | ↳ Registry of node types at start-up | Savinien | P0 | S1 | | 0.5 | |
| T11.3 | [#54](https://github.com/Savapitech/AREA/issues/54) | Server | ↳ Versioned service discovery endpoint about.json | Savinien | P0 | S1 | | 0.5 | |
| T12 | [#55](https://github.com/Savapitech/AREA/issues/55) | Server | **Workflow API (create, list, update, enable, delete) with validation on save: one condition, two branches that do not merge, key paths against declared keys** | Titouan | P0 | S2 | 12-07 → 12-13 | 2 | T05, T11 |
| T12.1 | [#56](https://github.com/Savapitech/AREA/issues/56) | Server | ↳ Workflow endpoints: create, list, update, enable, delete | Titouan | P0 | S2 | | 0.5 | |
| T12.2 | [#57](https://github.com/Savapitech/AREA/issues/57) | Server | ↳ Structural validation: one condition, two branches, no merge | Titouan | P0 | S2 | | 0.5 | |
| T12.3 | [#58](https://github.com/Savapitech/AREA/issues/58) | Server | ↳ Key path validation against declared keys | Titouan | P0 | S2 | | 0.5 | |
| T12.4 | [#59](https://github.com/Savapitech/AREA/issues/59) | Server | ↳ Tests on a set of invalid workflows | Titouan | P0 | S2 | | 0.5 | |
| T13 | [#60](https://github.com/Savapitech/AREA/issues/60) | Server | **Key path substitution, data only, with the documented behavior for missing values** | Enzo | P0 | S2 | 12-07 → 12-13 | 1 | T12 |
| T14 | [#61](https://github.com/Savapitech/AREA/issues/61) | Server | **ENG-ASYNC: queue (BullMQ against pg-boss, measured) and runner entry point, timeouts, capacity from configuration** | Savinien | P0 | S2 | 12-07 → 12-13 | 3 | T02, T11 |
| T14.1 | [#62](https://github.com/Savapitech/AREA/issues/62) | Server | ↳ BullMQ against pg-boss, measured and decided | Savinien | P0 | S2 | | 1 | |
| T14.2 | [#63](https://github.com/Savapitech/AREA/issues/63) | Server | ↳ Run enqueued when an Action is detected | Savinien | P0 | S2 | | 0.5 | |
| T14.3 | [#64](https://github.com/Savapitech/AREA/issues/64) | Server | ↳ Runner entry point without HTTP server | Savinien | P0 | S2 | | 0.5 | |
| T14.4 | [#65](https://github.com/Savapitech/AREA/issues/65) | Server | ↳ Timeouts on third party calls | Savinien | P0 | S2 | | 0.5 | |
| T14.5 | [#66](https://github.com/Savapitech/AREA/issues/66) | Server | ↳ Runner capacity from configuration, scaled with Compose | Savinien | P0 | S2 | | 0.5 | |
| T15 | [#67](https://github.com/Savapitech/AREA/issues/67) | Server | **Execution in the runners: walk the nodes, condition branch, run and node results persisted and exposed by the API** | Savinien | P0 | S2 | 12-07 → 12-13 | 2 | T13, T14 |
| T15.1 | [#68](https://github.com/Savapitech/AREA/issues/68) | Server | ↳ Walk of the nodes and condition branches | Savinien | P0 | S2 | | 1 | |
| T15.2 | [#69](https://github.com/Savapitech/AREA/issues/69) | Server | ↳ Run and node results persisted | Savinien | P0 | S2 | | 0.5 | |
| T15.3 | [#70](https://github.com/Savapitech/AREA/issues/70) | Server | ↳ Run history endpoints | Savinien | P0 | S2 | | 0.5 | |
| T16 | [#71](https://github.com/Savapitech/AREA/issues/71) | Server | **Hooks: polling scheduler, deduplication by source and external id, runs enqueued** | Arthur | P0 | S2 | 12-07 → 12-13 | 1.5 | T14 |
| T16.1 | [#72](https://github.com/Savapitech/AREA/issues/72) | Server | ↳ Polling scheduler | Arthur | P0 | S2 | | 0.5 | |
| T16.2 | [#73](https://github.com/Savapitech/AREA/issues/73) | Server | ↳ Deduplication by source and external id | Arthur | P0 | S2 | | 0.5 | |
| T16.3 | [#74](https://github.com/Savapitech/AREA/issues/74) | Server | ↳ Runs enqueued on detection, with tests | Arthur | P0 | S2 | | 0.5 | |
| T18 | [#80](https://github.com/Savapitech/AREA/issues/80) | Connector | **GitHub: 3 Actions, 2 REActions** | Arthur | P0 | S2 | 12-07 → 12-13 | 2 | T10, T11 |
| T18.1 | [#81](https://github.com/Savapitech/AREA/issues/81) | Connector | ↳ Actions: issue opened, pull request opened, release published | Arthur | P0 | S2 | | 1 | |
| T18.2 | [#82](https://github.com/Savapitech/AREA/issues/82) | Connector | ↳ REActions: create an issue, comment | Arthur | P0 | S2 | | 1 | |
| T19 | [#83](https://github.com/Savapitech/AREA/issues/83) | Connector | **Discord: 1 Action, 1 REAction** | Arthur | P0 | S2 | 12-07 → 12-13 | 1.5 | T10, T11 |
| T19.1 | [#84](https://github.com/Savapitech/AREA/issues/84) | Connector | ↳ Bot installation through OAuth 2.0 | Arthur | P0 | S2 | | 0.5 | |
| T19.2 | [#85](https://github.com/Savapitech/AREA/issues/85) | Connector | ↳ Action: message with a keyword | Arthur | P0 | S2 | | 0.5 | |
| T19.3 | [#86](https://github.com/Savapitech/AREA/issues/86) | Connector | ↳ REAction: send a message | Arthur | P0 | S2 | | 0.5 | |
| T20 | [#87](https://github.com/Savapitech/AREA/issues/87) | Web | **Registration, confirmation and login pages** | Enzo | P0 | S1 | 11-30 → 12-06 | 1.5 | T06, T08 |
| T20.1 | [#88](https://github.com/Savapitech/AREA/issues/88) | Web | ↳ Registration and confirmation pages | Enzo | P0 | S1 | | 0.75 | |
| T20.2 | [#89](https://github.com/Savapitech/AREA/issues/89) | Web | ↳ Login page and session handling | Enzo | P0 | S1 | | 0.75 | |
| T21 | [#90](https://github.com/Savapitech/AREA/issues/90) | Web | **Services page: catalogue from about.json, subscribe and unsubscribe through OAuth** | Enzo | P0 | S2 | 12-07 → 12-13 | 1 | T10, T20 |
| T22 | [#91](https://github.com/Savapitech/AREA/issues/91) | Web | **Workflow list: enable, disable, delete** | Enzo | P0 | S2 | 12-07 → 12-13 | 0.5 | T12, T20 |
| T23 | [#92](https://github.com/Savapitech/AREA/issues/92) | Web | **Builder v1 with React Flow: trigger, condition, reactions, node forms from the catalogue, key path picker, save errors shown** | Enzo | P0 | S2 | 12-07 → 12-13 | 3 | T12, T21 |
| T23.1 | [#93](https://github.com/Savapitech/AREA/issues/93) | Web | ↳ Canvas with trigger, condition and reactions | Enzo | P0 | S2 | | 1 | |
| T23.2 | [#94](https://github.com/Savapitech/AREA/issues/94) | Web | ↳ Node forms generated from the catalogue | Enzo | P0 | S2 | | 1 | |
| T23.3 | [#95](https://github.com/Savapitech/AREA/issues/95) | Web | ↳ Key path picker | Enzo | P0 | S2 | | 0.5 | |
| T23.4 | [#96](https://github.com/Savapitech/AREA/issues/96) | Web | ↳ Save with the validation errors of the server shown | Enzo | P0 | S2 | | 0.5 | |
| T24 | [#97](https://github.com/Savapitech/AREA/issues/97) | Mobile | **Login and registration, token in secure storage** | Arthur | P0 | S2 | 12-07 → 12-13 | 1.5 | T07, T08 |
| T24.1 | [#98](https://github.com/Savapitech/AREA/issues/98) | Mobile | ↳ Login and registration screens | Arthur | P0 | S2 | | 1 | |
| T24.2 | [#99](https://github.com/Savapitech/AREA/issues/99) | Mobile | ↳ Token in secure storage, logout | Arthur | P0 | S2 | | 0.5 | |
| T27 | [#102](https://github.com/Savapitech/AREA/issues/102) | Feature | **SYS-SECRETS: secret scan of the content and the history in CI, no secret in logs** | Arthur | P0 | S1 | 11-30 → 12-06 | 1 | T02, T03 |
| T28 | [#103](https://github.com/Savapitech/AREA/issues/103) | Feature | **SEC-DEPS: OSV-Scanner on the server and both clients in CI, blocking threshold, report** | Arthur | P0 | S1 | 11-30 → 12-06 | 1 | T03 |
| T29 | [#104](https://github.com/Savapitech/AREA/issues/104) | Feature | **SEC-CRYPTO: tokens encrypted with AES-256-GCM, key outside code and database, tamper detection, rotation documented** | Titouan | P0 | S2 | 12-07 → 12-13 | 1.5 | T10 |
| T29.1 | [#105](https://github.com/Savapitech/AREA/issues/105) | Feature | ↳ Tokens encrypted with AES-256-GCM | Titouan | P0 | S2 | | 0.5 | |
| T29.2 | [#106](https://github.com/Savapitech/AREA/issues/106) | Feature | ↳ Key provisioning and rotation, documented | Titouan | P0 | S2 | | 0.5 | |
| T29.3 | [#107](https://github.com/Savapitech/AREA/issues/107) | Feature | ↳ Tamper detection, database dump before and after | Titouan | P0 | S2 | | 0.5 | |
| T30 | [#108](https://github.com/Savapitech/AREA/issues/108) | Feature | **ENG-ASYNC evidence: runner stopped, runs queued, runner restarted, no run lost** | Savinien | P0 | S2 | 12-07 → 12-13 | 0.5 | T15 |
| T31 | [#109](https://github.com/Savapitech/AREA/issues/109) | Quality | **Test that fails when the server and its OpenAPI description disagree, run in CI** | Arthur | P0 | S1 | 11-30 → 12-06 | 1 | T04, T03 |
| T32 | [#110](https://github.com/Savapitech/AREA/issues/110) | Quality | **Tests of the important behaviors: authentication, workflow validation, execution** | Enzo | P0 | S2 | 12-07 → 12-13 | 1.5 | T08, T12, T15 |
| T32.1 | [#111](https://github.com/Savapitech/AREA/issues/111) | Quality | ↳ Authentication tests | Enzo | P0 | S2 | | 0.5 | |
| T32.2 | [#112](https://github.com/Savapitech/AREA/issues/112) | Quality | ↳ Workflow validation tests | Enzo | P0 | S2 | | 0.5 | |
| T32.3 | [#113](https://github.com/Savapitech/AREA/issues/113) | Quality | ↳ Execution tests | Enzo | P0 | S2 | | 0.5 | |
| T33 | [#114](https://github.com/Savapitech/AREA/issues/114) | Docs | **First technical documentation: core architecture, workflow model and failure semantics** | Titouan | P0 | S2 | 12-07 → 12-13 | 1 | T12, T15 |
| T34 | [#115](https://github.com/Savapitech/AREA/issues/115) | Docs | **Updated plan, analysis of the changes, revision of the feature selection** | Savinien | P0 | S2 | 12-07 → 12-13 | 0.5 | - |
| T35 | [#116](https://github.com/Savapitech/AREA/issues/116) | Demo | **MVP workflow end to end on Compose: GitHub issue opened, condition on its title, Discord message and GitHub comment** | Savinien | P0 | S2 | 12-07 → 12-13 | 0.5 | T15, T16, T18, T19, T23 |
| T36 | [#117](https://github.com/Savapitech/AREA/issues/117) | Demo | **MVP rehearsal: each member explains their own contribution** | All | P0 | S2 | 12-07 → 12-13 | 0.5 | T35 |
| | | | **Final** | | | | | | |
| T09 | [#43](https://github.com/Savapitech/AREA/issues/43) | Server | **OpenID Connect login with Google and its button in the web client, link of the external identity to a local account, documented** | Titouan | P1 | S3 | 12-14 → 12-20 | 2 | T08 |
| T09.1 | [#44](https://github.com/Savapitech/AREA/issues/44) | Server | ↳ Google OpenID Connect flow on the server | Titouan | P1 | S3 | | 1 | |
| T09.2 | [#45](https://github.com/Savapitech/AREA/issues/45) | Server | ↳ Linking rules between external and local identities, documented | Titouan | P1 | S3 | | 0.5 | |
| T09.3 | [#46](https://github.com/Savapitech/AREA/issues/46) | Server | ↳ Google login button and callback in the web client | Titouan | P1 | S3 | | 0.5 | |
| T17 | [#75](https://github.com/Savapitech/AREA/issues/75) | Connector | **Gmail: 2 Actions, 2 REActions** | Titouan | P1 | S3 | 12-14 → 12-20 | 2 | T10, T11 |
| T17.1 | [#76](https://github.com/Savapitech/AREA/issues/76) | Connector | ↳ Action: mail received, filtered by sender or subject | Titouan | P1 | S3 | | 0.5 | |
| T17.2 | [#77](https://github.com/Savapitech/AREA/issues/77) | Connector | ↳ Action: mail with an attachment received | Titouan | P1 | S3 | | 0.5 | |
| T17.3 | [#78](https://github.com/Savapitech/AREA/issues/78) | Connector | ↳ REAction: send a mail | Titouan | P1 | S3 | | 0.5 | |
| T17.4 | [#79](https://github.com/Savapitech/AREA/issues/79) | Connector | ↳ REAction: label or archive a mail | Titouan | P1 | S3 | | 0.5 | |
| T25 | [#100](https://github.com/Savapitech/AREA/issues/100) | Mobile | **Workflow list: enable and disable** | Arthur | P1 | S3 | 12-14 → 12-20 | 1 | T24 |
| T26 | [#101](https://github.com/Savapitech/AREA/issues/101) | Feature | **SYS-HEALTH: /health reporting the database, Google, Redis and the runners, answered within one second** | Titouan | P1 | S3 | 12-14 → 12-20 | 1 | T14 |
| T37 | [#118](https://github.com/Savapitech/AREA/issues/118) | Connector | **Google Calendar: 2 Actions, 1 REAction** | Titouan | P1 | S4 | 12-21 → 12-27 | 1.5 | T10, T11 |
| T37.1 | [#119](https://github.com/Savapitech/AREA/issues/119) | Connector | ↳ Actions: event starting soon, event created | Titouan | P1 | S4 | | 1 | |
| T37.2 | [#120](https://github.com/Savapitech/AREA/issues/120) | Connector | ↳ REAction: create an event | Titouan | P1 | S4 | | 0.5 | |
| T38 | [#121](https://github.com/Savapitech/AREA/issues/121) | Connector | **Notion: 1 Action, 2 REActions** | Enzo | P1 | S3 | 12-14 → 12-20 | 1.5 | T10, T11 |
| T38.1 | [#122](https://github.com/Savapitech/AREA/issues/122) | Connector | ↳ Action: page added to a database | Enzo | P1 | S3 | | 0.5 | |
| T38.2 | [#123](https://github.com/Savapitech/AREA/issues/123) | Connector | ↳ REActions: create a page, append content | Enzo | P1 | S3 | | 1 | |
| T39 | [#124](https://github.com/Savapitech/AREA/issues/124) | Connector | **Todoist: 2 Actions, 2 REActions** | Enzo | P1 | S3 | 12-14 → 12-20 | 1 | T10, T11 |
| T40 | [#125](https://github.com/Savapitech/AREA/issues/125) | Connector | **Telegram: 1 Action, 1 REAction** | Savinien | P1 | S3 | 12-14 → 12-20 | 1 | T11 |
| T41 | [#126](https://github.com/Savapitech/AREA/issues/126) | Connector | **Reachy Mini: robot address validated, 4 Actions (NFC, speech, face, IMU), 4 REActions** | Savinien | P1 | S3 | 12-14 → 12-20 | 3 | T11, T16 |
| T41.1 | [#127](https://github.com/Savapitech/AREA/issues/127) | Connector | ↳ Robot address in the subscription, validated before any call | Savinien | P1 | S3 | | 0.5 | |
| T41.2 | [#128](https://github.com/Savapitech/AREA/issues/128) | Connector | ↳ Actions: NFC tag scanned, robot picked up or shaken | Savinien | P1 | S3 | | 0.5 | |
| T41.3 | [#129](https://github.com/Savapitech/AREA/issues/129) | Connector | ↳ Actions: speech detected, face detected | Savinien | P1 | S3 | | 0.5 | |
| T41.4 | [#130](https://github.com/Savapitech/AREA/issues/130) | Connector | ↳ REActions: play an emotion or a dance, play a sound | Savinien | P1 | S3 | | 0.5 | |
| T41.5 | [#131](https://github.com/Savapitech/AREA/issues/131) | Connector | ↳ REActions: turn the head, wake up or go to sleep | Savinien | P1 | S3 | | 0.5 | |
| T41.6 | [#132](https://github.com/Savapitech/AREA/issues/132) | Connector | ↳ Tests against a recorded mock of the robot API | Savinien | P1 | S3 | | 0.5 | |
| T42 | [#133](https://github.com/Savapitech/AREA/issues/133) | Connector | **Spotify: 1 Action, 2 REActions** | Arthur | P2 | S5 | 12-28 → 01-03 | 1.5 | T10, T11 |
| T42.1 | [#134](https://github.com/Savapitech/AREA/issues/134) | Connector | ↳ Action: track liked | Arthur | P2 | S5 | | 0.5 | |
| T42.2 | [#135](https://github.com/Savapitech/AREA/issues/135) | Connector | ↳ REActions: add to a playlist, like a track | Arthur | P2 | S5 | | 1 | |
| T43 | [#136](https://github.com/Savapitech/AREA/issues/136) | Feature | **ENG-RETRY: retries with growing delays from configuration, idempotent REActions, dead letter store and replay** | Savinien | P1 | S4 | 12-21 → 12-27 | 3 | T15 |
| T43.1 | [#137](https://github.com/Savapitech/AREA/issues/137) | Feature | ↳ Retry policy with growing delays, from configuration | Savinien | P1 | S4 | | 1 | |
| T43.2 | [#138](https://github.com/Savapitech/AREA/issues/138) | Feature | ↳ Idempotency of side-effecting REActions | Savinien | P1 | S4 | | 1 | |
| T43.3 | [#139](https://github.com/Savapitech/AREA/issues/139) | Feature | ↳ Dead letter store, inspection and replay | Savinien | P1 | S4 | | 1 | |
| T44 | [#140](https://github.com/Savapitech/AREA/issues/140) | Feature | **SYS-OBS: immutable run records, Prometheus metrics, provisioned Grafana dashboard, web views of the runs** | Enzo | P1 | S4 | 12-21 → 12-27 | 3 | T15 |
| T44.1 | [#141](https://github.com/Savapitech/AREA/issues/141) | Feature | ↳ Immutable run records | Enzo | P1 | S4 | | 0.5 | |
| T44.2 | [#142](https://github.com/Savapitech/AREA/issues/142) | Feature | ↳ Prometheus metrics endpoint | Enzo | P1 | S4 | | 0.5 | |
| T44.3 | [#143](https://github.com/Savapitech/AREA/issues/143) | Feature | ↳ Grafana dashboard provisioned with the stack | Enzo | P1 | S4 | | 1 | |
| T44.4 | [#144](https://github.com/Savapitech/AREA/issues/144) | Feature | ↳ Web views: activity over a period, AREA that fail most | Enzo | P1 | S4 | | 1 | |
| T45 | [#145](https://github.com/Savapitech/AREA/issues/145) | Feature | **SYS-BACKUP: scheduled pg_dump outside the container, restore script, worst case loss stated** | Titouan | P1 | S4 | 12-21 → 12-27 | 1.5 | T02, T29 |
| T45.1 | [#146](https://github.com/Savapitech/AREA/issues/146) | Feature | ↳ Scheduled pg_dump stored outside the container | Titouan | P1 | S4 | | 0.5 | |
| T45.2 | [#147](https://github.com/Savapitech/AREA/issues/147) | Feature | ↳ Restore script | Titouan | P1 | S4 | | 0.5 | |
| T45.3 | [#148](https://github.com/Savapitech/AREA/issues/148) | Feature | ↳ Worst case loss and protection of tokens in backups, documented | Titouan | P1 | S4 | | 0.5 | |
| T46 | [#149](https://github.com/Savapitech/AREA/issues/149) | Feature | **SYS-RELEASE: images tagged by commit and published, release on tag with APK and changelog, deployment without build, automatic rollback, README badge** | Enzo | P1 | S5 | 12-28 → 01-03 | 3 | T03 |
| T46.1 | [#150](https://github.com/Savapitech/AREA/issues/150) | Feature | ↳ Images tagged with the commit and published | Enzo | P1 | S5 | | 0.5 | |
| T46.2 | [#151](https://github.com/Savapitech/AREA/issues/151) | Feature | ↳ Release on tag with the APK and a changelog | Enzo | P1 | S5 | | 1 | |
| T46.3 | [#152](https://github.com/Savapitech/AREA/issues/152) | Feature | ↳ Deployment of published images, rollback when the post-deployment check fails | Enzo | P1 | S5 | | 1 | |
| T46.4 | [#153](https://github.com/Savapitech/AREA/issues/153) | Feature | ↳ Redeploy of an earlier release, README badge | Enzo | P1 | S5 | | 0.5 | |
| T47 | [#154](https://github.com/Savapitech/AREA/issues/154) | Feature | **SYS-K8S: manifests, several server replicas, configuration and secrets from the cluster, hooks detected once, diagnosis of a broken component** | Arthur | P1 | S6 | 01-04 → 01-10 | 3.5 | T46, T27 |
| T47.1 | [#155](https://github.com/Savapitech/AREA/issues/155) | Feature | ↳ Manifests of the whole product | Arthur | P1 | S6 | | 1 | |
| T47.2 | [#156](https://github.com/Savapitech/AREA/issues/156) | Feature | ↳ Server replicas, configuration and secrets from cluster objects | Arthur | P1 | S6 | | 1 | |
| T47.3 | [#157](https://github.com/Savapitech/AREA/issues/157) | Feature | ↳ Hooks detecting each event once with several replicas | Arthur | P1 | S6 | | 1 | |
| T47.4 | [#158](https://github.com/Savapitech/AREA/issues/158) | Feature | ↳ Diagnosis of a broken component with the cluster command line | Arthur | P1 | S6 | | 0.5 | |
| T48 | [#159](https://github.com/Savapitech/AREA/issues/159) | Mobile | **Google login through the system browser and a deep link** | Arthur | P1 | S3 | 12-14 → 12-20 | 1.5 | T09, T24 |
| T48.1 | [#160](https://github.com/Savapitech/AREA/issues/160) | Mobile | ↳ Login in the system browser and return through a deep link | Arthur | P1 | S3 | | 1 | |
| T48.2 | [#161](https://github.com/Savapitech/AREA/issues/161) | Mobile | ↳ Tests of the login flow | Arthur | P1 | S3 | | 0.5 | |
| T49 | [#162](https://github.com/Savapitech/AREA/issues/162) | Mobile | **Services: subscribe through OAuth in the browser** | Arthur | P1 | S3 | 12-14 → 12-20 | 1.5 | T10, T24 |
| T49.1 | [#163](https://github.com/Savapitech/AREA/issues/163) | Mobile | ↳ Services screen from about.json | Arthur | P1 | S3 | | 0.5 | |
| T49.2 | [#164](https://github.com/Savapitech/AREA/issues/164) | Mobile | ↳ OAuth subscription in the browser | Arthur | P1 | S3 | | 1 | |
| T50 | [#165](https://github.com/Savapitech/AREA/issues/165) | Mobile | **Run history: what each workflow did** | Arthur | P1 | S4 | 12-21 → 12-27 | 1 | T15, T25 |
| T51 | [#166](https://github.com/Savapitech/AREA/issues/166) | Mobile | **WCAG AA: meetsGuideline tests on every screen, FR/EN on the whole flow** | Arthur | P1 | S5 | 12-28 → 01-03 | 1 | T49 |
| T52 | [#167](https://github.com/Savapitech/AREA/issues/167) | Web | **Builder: keyboard and screen reader use, workflows with 4 reactions and more** | Enzo | P1 | S5 | 12-28 → 01-03 | 2 | T23 |
| T52.1 | [#168](https://github.com/Savapitech/AREA/issues/168) | Web | ↳ Keyboard use of the canvas | Enzo | P1 | S5 | | 1 | |
| T52.2 | [#169](https://github.com/Savapitech/AREA/issues/169) | Web | ↳ Screen reader announcements | Enzo | P1 | S5 | | 0.5 | |
| T52.3 | [#170](https://github.com/Savapitech/AREA/issues/170) | Web | ↳ Workflows with 4 reactions and more | Enzo | P1 | S5 | | 0.5 | |
| T53 | [#171](https://github.com/Savapitech/AREA/issues/171) | Web | **Responsive layout, visual consistency, FR/EN on the whole flow** | Enzo | P1 | S6 | 01-04 → 01-10 | 1.5 | T23 |
| T53.1 | [#172](https://github.com/Savapitech/AREA/issues/172) | Web | ↳ Responsive layout | Enzo | P1 | S6 | | 0.75 | |
| T53.2 | [#173](https://github.com/Savapitech/AREA/issues/173) | Web | ↳ FR/EN on the whole flow | Enzo | P1 | S6 | | 0.75 | |
| T54 | [#174](https://github.com/Savapitech/AREA/issues/174) | Mobile | **iOS build (bonus)** | Savinien | P2 | S6 | 01-04 → 01-10 | 1 | T49 |
| T55 | [#175](https://github.com/Savapitech/AREA/issues/175) | Quality | **Unit and functional tests of the success and failure paths** | Titouan | P1 | S6 | 01-04 → 01-10 | 2 | T32 |
| T55.1 | [#176](https://github.com/Savapitech/AREA/issues/176) | Quality | ↳ Server success and failure paths | Titouan | P1 | S6 | | 1 | |
| T55.2 | [#177](https://github.com/Savapitech/AREA/issues/177) | Quality | ↳ Client success and failure paths | Titouan | P1 | S6 | | 1 | |
| T56 | [#178](https://github.com/Savapitech/AREA/issues/178) | Demo | **Incident workflow with 5 reactions, end to end** | Savinien | P1 | S6 | 01-04 → 01-10 | 0.5 | T17, T37, T38, T39, T41 |
| T57 | [#179](https://github.com/Savapitech/AREA/issues/179) | Docs | **README: setup, operation and public API** | Titouan | P1 | S6 | 01-04 → 01-10 | 1 | - |
| T58 | [#180](https://github.com/Savapitech/AREA/issues/180) | Docs | **HOWTOCONTRIBUTE: add a service, an Action, a REAction and a node** | Savinien | P1 | S6 | 01-04 → 01-10 | 1 | T11 |
| T59 | [#181](https://github.com/Savapitech/AREA/issues/181) | Docs | **Persistence model and data structures, workflow model and failure semantics (final)** | Titouan | P1 | S6 | 01-04 → 01-10 | 1 | T33 |
| T60 | [#182](https://github.com/Savapitech/AREA/issues/182) | Docs | **Accessibility audit report: web client** | Enzo | P1 | S6 | 01-04 → 01-10 | 1 | T52, T53 |
| T61 | [#183](https://github.com/Savapitech/AREA/issues/183) | Docs | **Accessibility audit report: mobile client** | Arthur | P1 | S6 | 01-04 → 01-10 | 1 | T51 |
| T62 | [#184](https://github.com/Savapitech/AREA/issues/184) | Docs | **Evidence pages of ENG-ASYNC and ENG-RETRY** | Savinien | P1 | S7 | 01-11 → 01-18 | 1 | T43 |
| T63 | [#185](https://github.com/Savapitech/AREA/issues/185) | Docs | **Evidence pages of SEC-CRYPTO (security template), SYS-BACKUP and SYS-HEALTH** | Titouan | P1 | S7 | 01-11 → 01-18 | 1 | T45 |
| T64 | [#186](https://github.com/Savapitech/AREA/issues/186) | Docs | **Evidence pages of SYS-OBS and SYS-RELEASE** | Enzo | P1 | S7 | 01-11 → 01-18 | 1 | T44, T46 |
| T65 | [#187](https://github.com/Savapitech/AREA/issues/187) | Docs | **Evidence pages of SYS-K8S, SYS-SECRETS and SEC-DEPS (security template)** | Arthur | P1 | S7 | 01-11 → 01-18 | 1 | T47 |
| T66 | [#188](https://github.com/Savapitech/AREA/issues/188) | Docs | **Architecture decisions: alternatives, consequences, revisions, and the answer to each member's question** | All | P1 | S7 | 01-11 → 01-18 | 1 | - |
| T67 | [#189](https://github.com/Savapitech/AREA/issues/189) | Docs | **Final planning artifacts and post-mortem** | All | P1 | S7 | 01-11 → 01-18 | 1 | - |
| T68 | [#190](https://github.com/Savapitech/AREA/issues/190) | Demo | **Presentation, demonstration script and fallback recording (Reachy and third parties)** | All | P0 | S7 | 01-11 → 01-18 | 1.5 | T56 |
| T68.1 | [#191](https://github.com/Savapitech/AREA/issues/191) | Demo | ↳ Slides | All | P0 | S7 | | 0.5 | |
| T68.2 | [#192](https://github.com/Savapitech/AREA/issues/192) | Demo | ↳ Demonstration script | All | P0 | S7 | | 0.5 | |
| T68.3 | [#193](https://github.com/Savapitech/AREA/issues/193) | Demo | ↳ Fallback recording | All | P0 | S7 | | 0.5 | |

## Load per member, in days

| Member | S1 | S2 | S3 | S4 | S5 | S6 | S7 | MVP | Final | Total |
| ------ | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Savinien | 5 | 7 | 4 | 3 | 0 | 2.5 | 4.5 | 12 | 14 | 26 |
| Titouan | 4.5 | 7 | 5 | 3 | 0 | 4 | 4.5 | 11.5 | 16.5 | 28 |
| Enzo | 2.5 | 7.5 | 2.5 | 3 | 5 | 2.5 | 4.5 | 10 | 17.5 | 27.5 |
| Arthur | 4 | 7 | 4 | 1 | 2.5 | 4.5 | 4.5 | 11 | 16.5 | 27.5 |

