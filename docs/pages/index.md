# AREA developer documentation {#mainpage}

AREA is an automation platform inspired by IFTTT and Zapier. Users subscribe to
third party services and build workflows: an Action detected in one service
starts one or more REActions in others. The product is made of an application
server, a web client and a mobile client that both query the server.

This website is the developer documentation of the project. It explains the
technical decisions, how they were tested and how to reproduce every measure
they rely on.

## Where to start

| If you want to | Read |
| -------------- | ---- |
| Know why the application server uses NestJS | @ref backend_selection |
| Reproduce the back-end measures | @ref backend_selection_evidence |
| Know why the data is stored in PostgreSQL | @ref persistence_selection |
| Know why the server uses TypeORM | @ref persistence_selection_orm |
| Reproduce the persistence measures | @ref persistence_selection_evidence |
| Know why the web client uses React | @ref web_selection |
| Reproduce the web measures | @ref web_selection_evidence |
| Know why the mobile client uses Flutter | @ref mobile_selection |
| Reproduce the mobile measures | @ref mobile_selection_evidence |
| Know which services, Actions and REActions the product offers | @ref services |
| Understand the core architecture, the workflow model and its failures | @ref architecture |
| Know why workflows run in separate runners | @ref workflow_runners |
| Know why the runners take their runs from BullMQ | @ref queue_selection |
| Know how a node uses the output of a previous node | @ref key_paths |
| Know how the Actions are detected without a client | @ref hooks |
| Know how long the server waits for a third party | @ref outgoing_calls |
| Know which dependency is failing | @ref health_checks |
| Know why a finished run can no longer be changed | @ref immutable_runs |
| Know how services are connected with OAuth 2.0 and how their tokens are kept | @ref oauth_lifecycle |
| Configure Google sign-in and understand account creation and linking | @ref google_authentication |
| Know how third party tokens are encrypted and how encryption keys are managed | @ref token_encryption |
| Back up the database and restore it | @ref backups |
| Know why dependencies are scanned with Trivy | @ref dependency_scanning_selection |
| Know which additional features we selected and who owns them | @ref additional_features |
| See the evidence of the security features | @ref security_evidence |
| Know where the secrets live and how they are scanned | @ref secrets |
| Know the architecture question of each member | @ref architecture_questions |
| Know how the project is organized | @ref project_organization |
| See every task, its owner and its sprint | @ref task_breakdown |
| Know what changed since the Plan, and why | @ref plan_changes |
| See the state of the project at the MVP | @ref mvp_status |
| Know the licenses we depend on and the personal data we hold | @ref legal |

## Project at a glance

| Item | Value |
| ---- | ----- |
| Application server | NestJS on Node.js 24, TypeScript |
| Database | PostgreSQL 17, through TypeORM |
| Web client | React, TypeScript, React Flow for the builder |
| Mobile client | Flutter, Dart (Android, iOS as a bonus) |
| Build and run | Docker Compose |
| Documentation | Doxygen with doxygen-awesome-css, built with `make docs` |

## Building this documentation

```sh
make docs
```

The website is written to `build/docs/html`. The continuous integration builds
it on every pull request, fails on any Doxygen warning, and publishes it from
`main`.

## Guides

- @subpage backend_selection
- @subpage persistence_selection
- @subpage web_selection
- @subpage mobile_selection
- @subpage services
- @subpage architecture
- @subpage workflow_runners
- @subpage queue_selection
- @subpage key_paths
- @subpage hooks
- @subpage outgoing_calls
- @subpage health_checks
- @subpage immutable_runs
- @subpage oauth_lifecycle
- @subpage google_authentication
- @subpage token_encryption
- @subpage backups
- @subpage dependency_scanning_selection
- @subpage additional_features
- @subpage security_evidence
- @subpage secrets
- @subpage architecture_questions
- @subpage project_organization
- @subpage task_breakdown
- @subpage plan_changes
- @subpage mvp_status
- @subpage legal
