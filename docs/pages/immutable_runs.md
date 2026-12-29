# Immutable run records (SYS-OBS) {#immutable_runs}

[TOC]

A run is the record of what a workflow did: when it started, what it received,
what each node returned and how it ended. Once a run is finished, nobody can
change it or delete it, not even with an SQL query typed by hand in the
database. The history is what the metrics and the activity page count, so it
must say the same thing tomorrow as today.

## 1. What is refused

PostgreSQL enforces it, with triggers created by the migration
`AddImmutableRuns`. A run is finished when its status is `succeeded` or
`failed`.

| Table | Query | Result |
| ----- | ----- | ------ |
| `runs` | `UPDATE` or `DELETE` of a finished run | Refused |
| `node_results` | `UPDATE` or `DELETE` of a result of a finished run | Refused |

The error is `restrict_violation` (code `23001`) and its message names the run.

The runner is not stopped by it: a run that has not finished is written as
before, from `queued` to `running` and then to `succeeded` or `failed`, and the
result of each node is written while its run runs.

## 2. When a workflow or an account is deleted

Deleting a workflow deletes its runs and the results of their nodes, and so
does deleting the account that owns it. The foreign keys of `runs` and
`node_results` are `ON DELETE CASCADE`, and that deletion is the one the
triggers allow.

We chose it because the event of a run holds what the Action detected, for
example the title of a task or the text of a message, which belongs to the
user. Someone who deletes their account expects it to go with it. Keeping the
runs after the workflow is gone was the other choice: the history would be
complete, but data of a deleted account would stay in the database.

A deletion sent by hand, `DELETE FROM runs`, is refused, whereas deleting the
workflow removes the same rows. The trigger tells them apart with
`pg_trigger_depth()`: a query sent by hand fires the trigger at depth 1, and a
foreign key that deletes in cascade fires it at a deeper level.

## 3. The limits

- An administrator of the database can drop the triggers
  (`DROP TRIGGER protect_runs ON runs`) and then change anything. The rule
  stops the application, a bug and a mistyped query, not the owner of the
  database. Nothing recorded in the same database could, so the backups of
  @ref backups are the copy that the rule does not touch.
- `TRUNCATE` does not fire these triggers: it empties a table without going
  through its rows.
- Adding a result to a finished run is not refused.

A backup restored with `make restore` brings the triggers back with the tables:
they are part of the dump.

## 4. Show it

The test `src/database/run-immutability.spec.ts` builds a database of its own,
runs the migration, then tries each query of the table above and checks the
error. It runs when `DB_HOST` is set, as in `backend/.env`, and is skipped
otherwise:

```sh
cd backend && npm test -- src/database
```

By hand, on a run that has finished:

```sh
docker compose exec postgres psql -U area -d area -c \
  "UPDATE runs SET status = 'running' WHERE status = 'succeeded'"
```

PostgreSQL answers `ERROR: run <id> is finished: it cannot be changed or deleted`.
