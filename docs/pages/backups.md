# Backup and restore (SYS-BACKUP) {#backups}

[TOC]

The database holds the accounts, the workflows, the connected services and
the run history. It is dumped on a schedule into a folder of the host, and
one command puts a dump back.

## 1. How it works

| Item | Value |
| ---- | ----- |
| What | `pg_dump --format=custom` of the whole `area` database |
| Where | `backups/` at the root of the repository, on the host, outside every container and every Docker volume |
| Name | `area-<UTC date and time>.dump`, for example `area-20261213T152226Z.dump` |
| When | Every `BACKUP_INTERVAL_SECONDS` (3600 by default), by the `backup` service of Docker Compose |
| How many | The `BACKUP_KEEP` most recent ones (48 by default, two days), older ones are removed |
| On demand | `make backup` |
| Restore | `make restore`, or `make restore BACKUP=backups/<file>` |

The `backup` service runs `tools/backup/backup.sh` in a `postgres:17`
container, the same version as the database. A dump is first written as
`.part`, then renamed: `make restore` never takes a dump still being
written. Each dump is readable by its owner only, and belongs to the owner
of `backups/` on the host rather than to root.

The first scheduled dump waits one interval after the service starts. A dump
taken at start would save an empty database after a reset, and that empty
dump would be the most recent one, the one `make restore` takes.

`tools/backup/restore.sh`, run by `make restore`:

1. lists the most recent dumps and says which one it restores;
2. stops the server and the runners, so nothing writes during the restore;
3. runs `pg_restore --clean --if-exists --single-transaction`: the tables
   are dropped and recreated from the dump in one transaction, so a failed
   restore leaves the database as it was;
4. starts the server and the runners again.

## 2. Worst case data loss

A dump every hour means that, in the worst case, the last hour before an
incident is lost: everything written after the last dump, for example a
workflow created 59 minutes after it. `make backup` before a risky
operation brings that loss to zero. With `BACKUP_INTERVAL_SECONDS=900`, it
is 15 minutes.

What is not in the dumps:

- **the queue in Redis**, which keeps its own volume (`appendonly`). A run
  recorded as `queued` in the restored dump is put back in the queue by the
  server one minute later (`RunsService.requeueStale`) and executed: its
  REActions run, even if they had already run before the incident;
- **the secrets of `backend/.env`**, in particular
  `OAUTH_TOKEN_ENCRYPTION_KEY` (next section).

## 3. Third party tokens in the backups

The OAuth tokens are encrypted with AES-256-GCM before they reach the
database (see @ref token_encryption). A dump only contains their
ciphertext: someone who obtains a dump cannot use the tokens.

The key is in `backend/.env`, never in the database, so it is not in the
dumps. This is what protects the tokens, and it has a consequence: the key
must be kept apart from the dumps, and a dump restored with another key
cannot decrypt its tokens. The users then have to connect their services
again, their workflows and their accounts are restored. After a key
rotation, the dumps taken before it need the previous key (section 9 of
@ref token_encryption).

The other personal data, email addresses and password hashes (bcrypt), is
in the dumps in the same form as in the database.

## 4. Evidence

| Criterion | How to observe it |
| --------- | ----------------- |
| Timestamped backups on a schedule, outside the database container | `ls backups/`, `docker compose logs backup`: one `backup written` per interval. Set `BACKUP_INTERVAL_SECONDS=60` in `.env` and `make up` to see it in a minute |
| A single documented command restores a backup | `make restore` |
| The evaluator destroys data and sees the product work on the previous data | Procedure below |
| The worst case data loss follows from the schedule | Section 2: one interval, one hour by default |
| Third party tokens in backups are protected | Section 3 |

Procedure, played on 2026-12-13 on a copy of the product started with
Docker Compose:

```sh
make backup                                      # backup written: area-...dump
docker compose exec postgres psql -U area -d area -c 'TRUNCATE users CASCADE'
# the login is refused (401), the workflows are gone
make restore                                     # restored backups/area-...dump
# the login works, the workflow is back, a manual run of it succeeds
```

The same with the database volume itself destroyed:

```sh
make backup
docker compose down -v && make up                # empty database
make restore
```

Observed: the restore took 17 seconds, the account and the workflow came
back, and the workflow could be enabled and run.

## 5. Limits

- The dumps are on the same machine as the database. A lost disk loses
  both: copying `backups/` elsewhere is not automated.
- The dumps are not encrypted as files, only the tokens inside them are.
  Anyone who reads `backups/` reads the email addresses and the password
  hashes.
- A restore removes everything written after the dump it restores.
- A dump is not checked after it is written. A dump that cannot be restored
  is only noticed by `make restore`, which then leaves the database
  unchanged.
