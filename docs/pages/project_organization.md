# Project organization {#project_organization}

[TOC]

This page explains how the group organizes the project: the calendar, the
team, the method, and the tools that hold the tasks, the code and the
documentation.

## 1. Calendar

The project started on 2026-11-23. Its three milestones are GitHub milestones
of the repository, and every task belongs to one of them.

| Milestone | Due | What is delivered |
| --------- | --- | ----------------- |
| Plan | 2026-11-30 | Technology selections, additional features, architecture questions, task breakdown, this organization |
| Minimum Viable Product | 2026-12-14 | A deployable product with a workflow running end to end (trigger, condition, two reactions), first technical documentation, updated plan, progress on a third of the feature points |
| Final Product | 2027-01-19 | The complete product, all selected features, documentation, accessibility audit, post-mortem, defense |

The work between the milestones is split into one-week sprints. Every task
carries the label of its sprint (`sprint 1` to `sprint 7`) in the project
board.

| Sprint | Dates | Milestone | Main goal |
| ------ | ----- | --------- | --------- |
| 1 | 2026-11-30 to 2026-12-06 | Minimum Viable Product | Repository layout, Docker Compose, CI, data model, local accounts, client skeletons, SYS-SECRETS and SEC-DEPS |
| 2 | 2026-12-07 to 2026-12-13 | Minimum Viable Product | OAuth 2.0 subscriptions, workflow API and validation, runners (ENG-ASYNC), hooks, GitHub and Discord, builder, SEC-CRYPTO, tests, MVP demo |
| 3 | 2026-12-14 to 2026-12-20 | Final Product | Google OpenID Connect, Gmail, Notion, Todoist, Telegram and Reachy Mini connectors, mobile services, SYS-HEALTH |
| 4 | 2026-12-21 to 2026-12-27 | Final Product | ENG-RETRY, SYS-OBS, SYS-BACKUP, Google Calendar, mobile run history |
| 5 | 2026-12-28 to 2027-01-03 | Final Product | SYS-RELEASE, accessible builder, mobile accessibility and translations, Spotify |
| 6 | 2027-01-04 to 2027-01-10 | Final Product | SYS-K8S, responsive web and translations, failure path tests, README, HOWTOCONTRIBUTE, accessibility audits |
| 7 | 2027-01-11 to 2027-01-18 | Final Product | Evidence pages, architecture decisions, final planning, post-mortem, presentation and demo |

Sprints 4 and 5 fall during the holidays and carry less work.

## 2. Team

| Member | GitHub account |
| ------ | -------------- |
| Savinien | `savalet` |
| Titouan | `Titouanhct` |
| Arthur | `Arthur-gtr` |
| Enzo | `eiffis` |

Each member owns the tasks assigned to them in the project board, and one
architecture question (see @ref architecture_questions).

## 3. Method

The group works in **Scrumban**: Scrum's sprints and meetings, on a Kanban
board. The board is the GitHub Project
[AREA](https://github.com/orgs/Savapitech/projects/8), and the three
milestones are the deadlines the sprints lead to.

| Status | Meaning |
| ------ | ------- |
| Todo | Planned and assigned, not started |
| In Progress | Being worked on by its assignee |
| Review | A pull request is open and waits for its checks and a review |
| Done | Merged into `main`, or the result is committed |

| Meeting | When | Purpose |
| ------- | ---- | ------- |
| Daily | Every working day during a sprint | What each member did, will do, and what blocks them |
| Weekly | Once a week | Review of the sprint that ends, planning of the next one, and update of the plan when evidence changed it |

The sprints give a rhythm to plan and review the work, and the board shows its
state at any time without waiting for a meeting. Each task stays small enough
to be done within a sprint, and a task blocked in a status is visible on the
board.

### Communication

The group communicates on **Discord**, between and during the meetings.

## 4. Tasks

- **One issue per task**, in the repository, added to the project board. Its
  title starts with its kind (`PoC:`, `Doc:`, and so on), it has an assignee
  and a milestone.
- **Sub-issues group a larger piece of work.** For example the front-end
  exploration (#1) has one sub-issue per prototyped framework (#2 to #5), the
  back-end exploration (#14) one per back-end (#7, #8, #10), and the mobile
  exploration (#6) one per mobile technology (#9, #11, #13).
- **Dependencies** between tasks are recorded on the issues ("blocked by"), so
  that the order of the work is visible.
- **The pull request closes its issue**, which moves it to Done.

The whole breakdown, with the owner, priority, sprint, estimate and
dependencies of each task, is in @ref task_breakdown.

## 5. Code

- **Branches.** One branch per piece of work, named after its kind:
  `feat/...`, `fix/...`, `docs/...`, `poc/...`.
- **Commits.** Messages follow Conventional Commits
  (`<type>(<scope>): <description>`). The continuous integration checks every
  commit of a pull request with `.github/scripts/check-commit-msg.sh` and fails
  on a message that does not follow the rules.
- **Pull requests.** Changes reach `main` through pull requests, merged once
  their checks pass.

## 6. Continuous integration and delivery

| Workflow | When | What it does |
| -------- | ---- | ------------ |
| EpitechCI | Every push and pull request | Checks the commit messages. On `main`, pushes the branch to the repository of the Epitech organization, which is the one evaluated. |
| Documentation | Every push and pull request on `main` | Builds this documentation with Doxygen and fails on any warning. On `main`, publishes it to [area.savalet.dev](http://area.savalet.dev/). |

The lint, test and build jobs of the server and of both clients are added with
their code, before the MVP, as the subject requires.

## 7. Documentation and evidence

- **Documentation.** This website, written in Markdown in `docs/pages/` and
  built with `make docs`. It holds the decisions, how they were tested and how
  to reproduce every measure they rely on.
- **Evidence.** The prototypes and the scripts that measure them are in
  `pocs/`, one folder per domain (`backend`, `database`, `web`, `mobile`). Every
  measured claim of a technology selection names the command that reproduces it.
