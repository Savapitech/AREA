# Additional features {#additional_features}

[TOC]

This page is the selection of additional features asked by the Plan milestone:
what we chose from the catalogue, why, what the group wants to learn from it,
and how the selection is planned. The detail of each feature is in the catalogue given
with the subject (`area-additional_features.pdf`).

## 1. Selection

The group has four members, so the selection must reach at least 2 × 4 = **8
points**. We selected **20**.

| Id | Feature | Points | Owner | Need behind it, in our words |
| -- | ------- | -----: | ----- | ---------------------------- |
| ENG-ASYNC | Asynchronous execution | 3 | Savinien | A slow partner must not slow the API or lose a run: workflows run in separate runners fed by a queue (see @ref workflow_runners). |
| ENG-RETRY | Retries and idempotency | 2 | Savinien | A transient error is retried with growing delays, a REAction never has its side effect twice, and a run that keeps failing is kept to be inspected and replayed. |
| SEC-CRYPTO | Encryption at rest | 2 | Titouan | A dump of the database must not reveal the OAuth tokens of the users: they are encrypted with an authenticated cipher, with a key outside the code and the database (see @ref token_encryption). |
| SYS-BACKUP | Backup and restore | 2 | Titouan | Scheduled PostgreSQL backups, stored outside its container, and one command that restores them. |
| SYS-HEALTH | Health checks | 1 | Titouan | One endpoint that names the failing dependency (database, identity providers, queue and runners) in under a second. |
| SYS-K8S | Container orchestration | 3 | Arthur | The product runs on a Kubernetes cluster with several server replicas and keeps answering when one is deleted. |
| SYS-SECRETS | Secrets management | 1 | Arthur | No secret in the sources, the history, the images or the logs, and a complete `.env.example` from which a fresh clone runs. |
| SEC-DEPS | Dependency scanning | 1 | Arthur | Vulnerable dependencies of the server and both clients are found on every contribution, and above a threshold they block it. |
| SYS-OBS | Observability | 3 | Enzo | Every run is recorded and the product's activity is visible over time: metrics read by Prometheus, a provisioned Grafana dashboard, and views in the web client. |
| SYS-RELEASE | Release automation | 2 | Enzo | Every version is built once, tagged with its commit, published, released with its APK and changelog, and rolled back automatically when it breaks. |
| | **Total** | **20** | | |

| Domain | Points | Features |
| ------ | -----: | -------- |
| Systems | 12 | SYS-K8S, SYS-OBS, SYS-BACKUP, SYS-RELEASE, SYS-HEALTH, SYS-SECRETS |
| Software engineering | 5 | ENG-ASYNC, ENG-RETRY |
| Security | 3 | SEC-CRYPTO, SEC-DEPS |
| Artificial intelligence | 0 | |

## 2. Learning rationale

The subject asks to choose against the weaknesses of the group rather than for
comfort, and across several domains.

- **Systems, 12 points.** It is where the group has the least experience: one
  member has worked with containers, orchestration and continuous integration,
  the three others on application code. Running the product on Kubernetes,
  releasing it, watching it and restoring it is what we want to learn.
- **Software engineering, 5 points.** ENG-ASYNC and ENG-RETRY are about the
  design of the workflow engine and its failure semantics: queues, delivery
  guarantees, idempotency: the part of the product with the most design
  decisions.
- **Security, 3 points.** SEC-CRYPTO and SEC-DEPS protect the most sensitive
  data the product holds, the third party tokens, and its supply chain.

Each member owns 5 points, so the effort is spread evenly across the group:

| Owner | Features | Points |
| ----- | -------- | -----: |
| Savinien | ENG-ASYNC, ENG-RETRY | 5 |
| Titouan | SEC-CRYPTO, SYS-BACKUP, SYS-HEALTH | 5 |
| Arthur | SYS-K8S, SYS-SECRETS, SEC-DEPS | 5 |
| Enzo | SYS-OBS, SYS-RELEASE | 5 |

The owner is also the assignee of the feature's issues in the project board
(see @ref project_organization). If ownership changes, both are updated.

**No artificial intelligence feature.** The AI features of the catalogue add
model evaluation, prompt versioning or human review on top of an AI node, and
mostly need AI-NODE (3 points) first. With 20 points selected, we keep the
effort on the engine, its operation and its security. The selection can be
revised once, at the MVP.

## 3. Why more than the minimum, and the risk

Twenty points are two and a half times the minimum, and a feature counts only
when all its criteria can be observed. We accept the risk because most of the
selection follows from architecture choices already made:

- ENG-ASYNC is the runner architecture of @ref workflow_runners, which we would
  build anyway, and ENG-RETRY completes it.
- SYS-SECRETS and SEC-DEPS extend the continuous integration the subject
  already requires.
- SYS-HEALTH, SYS-BACKUP and SEC-CRYPTO are small additions to the server and
  the database.

The features at risk are the three large ones, SYS-K8S, SYS-OBS and
SYS-RELEASE. If one of them is late at the MVP, it is the one we drop in the
revision, and the selection keeps at least 17 points.

## 4. Dependencies between features

| Feature | Depends on | Why |
| ------- | ---------- | --- |
| ENG-RETRY | ENG-ASYNC | Retries and the dead letter store live in the runners. |
| SYS-OBS | ENG-ASYNC | The runners write the run records that the metrics and the web views read. |
| SYS-HEALTH | ENG-ASYNC | The health endpoint reports the queue and the runners, which run the hooks' workflows. |
| SYS-BACKUP | SEC-CRYPTO | Third party tokens in the backups must be encrypted, or the documentation must state what protects them. |
| SYS-K8S | SYS-SECRETS, SYS-RELEASE | The cluster takes its secrets from cluster objects and runs the published images. |
| SYS-RELEASE | SEC-DEPS | The release pipeline runs on the same continuous integration as the scan. |

The queue of ENG-ASYNC is BullMQ with Redis. The catalogue asks for the choice
of the broker to be justified: it was measured against pg-boss, which keeps the
queue in PostgreSQL, in @ref queue_selection.

## 5. Plan by milestone

The MVP must show observable progress on at least a third of the selected
points, 7 of 20. We deliver 10: SYS-HEALTH and SYS-BACKUP came earlier than
planned (see @ref plan_changes, section 8).

| Milestone | Features delivered or observable | Points |
| --------- | -------------------------------- | -----: |
| MVP, 2026-12-14 | ENG-ASYNC, SEC-CRYPTO, SYS-SECRETS, SEC-DEPS, SYS-HEALTH, SYS-BACKUP | 10 |
| Final, 2027-01-19 | ENG-RETRY, SYS-K8S, SYS-OBS, SYS-RELEASE | 10 |

The tasks of each feature, with their dates and dependencies, are in the task
breakdown of the project.

## 6. Where the criteria are observed

Each delivered feature has an evidence section listing every acceptance
criterion of the catalogue and the command, test or screen that shows it.
The security features follow the evidence template given with the subject
(`area-security_evidence.pdf`).

| Feature | Evidence |
| ------- | -------- |
| ENG-ASYNC | @ref workflow_runners_evidence, broker choice in @ref queue_selection |
| SEC-CRYPTO | @ref security_evidence, section 1, and @ref token_encryption |
| SEC-DEPS | @ref security_evidence, section 2, and @ref dependency_scanning_selection |
| SYS-SECRETS | @ref secrets |
| SYS-HEALTH | @ref health_checks |
| SYS-BACKUP | @ref backups |
| ENG-RETRY, SYS-K8S, SYS-OBS, SYS-RELEASE | Final product |
