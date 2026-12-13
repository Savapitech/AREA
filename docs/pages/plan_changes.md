# Changes since the Plan {#plan_changes}

[TOC]

This page compares the plan of 2026-11-30 with what was done up to 2026-12-09,
during the first two sprints. For each change, it gives what caused it and what
it costs. The plan itself is in @ref task_breakdown.

**Short answer.** The team, the calendar and the 20 points of additional
features stay the same. Five technical points changed or were settled, and six
days of work of the first sprint ended at the start of the second one.

| Subject | In the plan | Now |
| ------- | ----------- | --- |
| Queue of the runs | BullMQ or pg-boss, to be measured | BullMQ on Redis |
| Dependency scanning | OSV-Scanner | Trivy |
| Continuous integration | Machines of GitHub | Our own machine, except for iOS |
| Android APK | Built by Docker Compose and by the continuous integration | Built by both since 2026-12-13, by Docker Compose on demand (`make apk`) |
| iOS build | Bonus, in sprint 6 | Built on every contribution since sprint 2 |
| SYS-HEALTH and SYS-BACKUP | Sprints 3 and 4 | Delivered at the MVP: 10 points observable instead of 7 |

## 1. The queue is BullMQ

**Cause.** The plan left the choice open until both candidates were measured
([#62](https://github.com/Savapitech/AREA/issues/62)). Neither lost a run, even
when a worker or the queue was killed. BullMQ did it with its default settings,
while pg-boss needed four settings changed. A run also starts faster: 2 ms after
being queued, against 9 ms (see @ref queue_selection).

**Cost.** No extra work, as the plan already had Redis in Docker Compose. But
Redis stays one more service to secure and monitor, where pg-boss would have
used PostgreSQL alone.

## 2. Trivy replaces OSV-Scanner

**Cause.** Both read the lockfiles of the server and of the two clients. Trivy
can also ignore the vulnerabilities that have no fix yet, so that they do not
block a contribution nobody can repair, and it can scan Docker images, which we
will publish with SYS-RELEASE (see @ref dependency_scanning_selection).

**Cost.** No coverage is lost, as both tools read the same lockfiles. Scanning
the Docker images is not done yet.

## 3. The continuous integration runs on our own machine

**Cause.** The builds were slow on the machines of GitHub, the APK first. The
jobs were moved to our own x86_64 machine on 2026-12-09. These are the durations
in the successful runs on `main` since 2026-12-07, ten before the move and two
after:

| Job | GitHub | Our machine |
| --- | -----: | ----------: |
| Docker Compose stack | 66 to 94 s | 26 and 30 s |
| Android APK | 194 to 320 s | 87 and 173 s |
| OpenAPI contract | 17 to 29 s | 21 and 22 s |

**Cost.**

- The machine is ours to maintain. The Android SDK had to be installed by the
  workflow, as GitHub provides it on its machines and ours had none.
- It keeps its state between two runs. A stack left by a previous run already
  made the Docker Compose job fail.
- Jobs wait for each other when several contributions arrive together: about
  90 to 130 s on one of the two runs, against 1 or 2 s before.
- The repository is public, so the code of a contribution runs on our machine.
  GitHub asks for an approval only for people who never contributed before.

The iOS build stays on GitHub, because it needs macOS. It is now the longest
job, so a whole run is not much shorter than before.

## 4. The APK is built by the continuous integration

**Cause.** The plan built the APK in Docker Compose too. The Android build tools
exist for x86_64 Linux only, and hang under emulation on the Apple Silicon
machines of the team (see @ref mobile_selection). The continuous integration
builds it on an x86_64 machine and keeps it with each run.

**Cost.** The Docker Compose stack did not produce the APK until 2026-12-13.

**Since 2026-12-13.** The service `client_mobile` of Docker Compose builds the
APK into the volume `apk`, and the web client serves it at `/client.apk`. It
is behind the profile `mobile` and started by `make apk`, not by `make up`:
on a machine that is not x86_64 the build is emulated and takes about 10
minutes (Apple M4 Pro with OrbStack, without cache), so the rest of the
product does not wait for it. The image installs Flutter 3.50.2 and the
Android SDK at pinned versions, checked by their checksums.

## 5. The iOS build came earlier

**Cause.** The group wants to keep iOS possible (see @ref mobile_selection), and
Flutter builds both platforms from the same code. With the build in the
continuous integration, a change that breaks iOS is seen when it is made.

**Cost.** A job of 190 to 340 s on every contribution. The application is built
without being signed, and running it on an iPhone remains a bonus
([#174](https://github.com/Savapitech/AREA/issues/174)).

## 6. Six days of sprint 1 ended in sprint 2

Out of the 16 days of work planned in sprint 1, 6 ended on 7 and 8 December
instead of 6 December:

| Task | Days | Ended |
| ---- | ---: | ----- |
| Node interface and registry ([#51](https://github.com/Savapitech/AREA/issues/51)) | 1.5 | 2026-12-07 |
| Mobile skeleton ([#37](https://github.com/Savapitech/AREA/issues/37)) | 1 | 2026-12-07 |
| Mobile job of the continuous integration ([#30](https://github.com/Savapitech/AREA/issues/30)) | 0.5 | 2026-12-07 |
| SYS-SECRETS ([#102](https://github.com/Savapitech/AREA/issues/102)) | 1 | 2026-12-08 |
| SEC-DEPS ([#103](https://github.com/Savapitech/AREA/issues/103)) | 1 | 2026-12-08 |
| OpenAPI contract test ([#109](https://github.com/Savapitech/AREA/issues/109)) | 1 | 2026-12-08 |

**Cause.** The last three run in the continuous integration, whose server and
web jobs were finished on 2026-12-06, the last day of the sprint. The mobile job
needed the mobile skeleton, finished on the 7th.

**Cost.** Sprint 2 started with these 6 days on top of its own 27. No task was
removed from the MVP and its date did not move.

## 7. The additional features do not change

The MVP is the last milestone at which the selection can change. It stays at 20
points:

- **The MVP needs 7 points in progress.** The tasks of SEC-CRYPTO, SYS-SECRETS
  and SEC-DEPS, 4 points, are finished. ENG-ASYNC, 3 points, is in progress: the
  queue and the runners work, and the execution of the nodes remains to be
  written. It was finished on 2026-12-11, see section 8.
- **The rule we had set does not apply.** The Plan says that SYS-K8S, SYS-OBS or
  SYS-RELEASE is dropped if it is late at the MVP. They are planned from sprint
  4 on, so none of them is late.

**Cost.** The risk described in @ref additional_features stays. SYS-K8S carries
most of it: it comes in sprint 6 and needs SYS-RELEASE, which leaves little time
if one of them is late. If it is not finished, its 3 points are lost and 17
remain, for a minimum of 8.

## 8. Two features delivered before their sprint

On 2026-12-13, the last day before the MVP, SYS-HEALTH (1 point, planned in
sprint 3) and SYS-BACKUP (2 points, planned in sprint 4) were delivered with
their evidence: @ref health_checks and @ref backups.

**Evidence that caused it.** The execution of the workflows, the last part
of ENG-ASYNC, was finished on 2026-12-11, two days before the MVP. Both
features are small additions next to it: SYS-HEALTH reads the state of the
database, the queue, the runners and the hooks, which now all exist, and
SYS-BACKUP is a container and two scripts.

**Cost.** About one day of work moved from sprints 3 and 4 to sprint 2, done
by Savinien on the tasks of Titouan, who stays their owner. Sprints 3 and 4
get that day back for the Google login and the Gmail connector. The MVP
shows 10 of the 20 points, half of the selection, instead of the 7 required.

While gathering the evidence, two problems of the continuous integration
were found and fixed the same day: the Gitleaks job reported no leak without
scanning anything (see @ref secrets), and Trivy had never blocked a
contribution in the history, so its threshold is now shown by a script that
provokes it (see @ref security_evidence).
