# Secrets management (SYS-SECRETS) {#secrets}

[TOC]

The secrets of AREA are the key signing the access tokens (`JWT_SECRET`),
the key encrypting the third party tokens (`OAUTH_TOKEN_ENCRYPTION_KEY`),
the client secrets of the OAuth applications, the Discord bot token, and the
passwords of PostgreSQL and Redis. None of them is in the sources, the
history, the images or the logs.

## 1. Where the secrets live

| Secret | Where | Created by |
| ------ | ----- | ---------- |
| `JWT_SECRET`, `OAUTH_TOKEN_ENCRYPTION_KEY` | `backend/.env`, readable by its owner only | `make setup`, 32 random bytes each (`openssl rand -hex 32`) |
| `BETTER_AUTH_SECRET` | `backend/.env`, readable by its owner only | `make setup`, 32 random bytes (`openssl rand -hex 32`) for Google sign-in (see @ref google_authentication) |
| OAuth client secrets, Discord bot token | `backend/.env` | The developer, from the GitHub, Discord and Google consoles |
| PostgreSQL and Redis passwords | `backend/.env` and `docker-compose.yml` | Development values, the services are not published on the host |

- `.env` files are ignored by git (`**/.env`), and by Docker
  (`backend/.dockerignore`, `frontend/.dockerignore`): they are never
  committed and never copied into an image.
- Docker Compose gives them to the containers as environment variables
  (`env_file`), when the container starts.
- The server refuses to start without them: a missing or short
  `JWT_SECRET`, or an encryption key that is not 64 hexadecimal characters,
  stops it at once with a message naming the variable, never its value.
- The continuous integration generates its own values with `make setup`.

Google sign-in additionally needs `GOOGLE_CLIENT_ID` and
`GOOGLE_CLIENT_SECRET` from the Google OAuth web client. Its settings are read
on the first Google request: missing Google configuration returns HTTP 503 on
those endpoints without preventing local AREA authentication from starting.

## 2. Secret scanning

Gitleaks scans the current content and the whole git history on every pull
request and every push to `main` (job `gitleaks` of
`.github/workflows/ci.yml`), and the ruleset of `main` requires it.

**The job did not scan before 2026-12-13.** In a GitHub job, `HOME` is
`/github/home`: git did not read the `safe.directory` setting of the
Gitleaks image, refused the repository (`detected dubious ownership`), and
Gitleaks reported `no leaks found` with nothing scanned. It was found while
gathering this evidence and fixed by giving git the setting through the
environment of the step. Reproduced in the image itself, with the
repository owned by another user: 0 commit scanned before the fix, 343
after.

Full scan of the history on 2026-12-13, 343 commits:

```sh
docker run --rm -v "$PWD:/repo:ro" zricethezav/gitleaks:v8.21.2 detect --source=/repo --redact
```

| Finding | What it is | Decision |
| ------- | ---------- | -------- |
| `generic-api-key` in `backend/src/auth/guards/jwt-auth.guard.spec.ts`, line 6, commit `16cfc83` | The key a unit test of the JWT guard uses to sign and check its own tokens. It exists only in that test and was never a key of a running product. | Not a secret: ignored by its fingerprint in `.gitleaksignore`, with the reason. Nothing to revoke. |

With `.gitleaksignore`: `no leaks found`, exit code 0.

## 3. Evidence

| Criterion | How to observe it |
| --------- | ----------------- |
| Secret scanning over the content and the history is clean, or every historical secret is revoked | Section 2: one finding, a test fixture, documented |
| A complete `.env.example` documents every variable with a description and a harmless placeholder | `backend/.env.example`, `.env.example`, `frontend/.env.example`: every variable the code reads, described, secrets left empty |
| A fresh clone configured from the example starts a running product | `git clone`, `make setup`, `make up`. Done on 2026-12-13 on a copy without any `.env`: health `OK`, web client 200, account created, verification email caught by Mailpit, login 200 |
| Secrets reach the containers through the environment, never through files or images | `docker compose exec backend env` shows them; the server image built on 2026-12-13 contained no `.env` file, none of the local secret values in any layer, and no secret in its build history |
| No secret in any service log during a full run | Section 4 |

## 4. Logs of a full run

On 2026-12-13, with the server and a runner: an account, GitHub connected
through OAuth, a workflow run that used the GitHub token, runs stopped and
restarted, the database and Redis stopped and paused. Every log was then
searched for each secret value used: the database password, `JWT_SECRET`,
the encryption key, the OAuth client secret and the access token, clear and
encrypted. **0 occurrence** in the 7 log files.

To do it on the product started with `make up`:

```sh
docker compose logs > all.log
for key in JWT_SECRET BETTER_AUTH_SECRET OAUTH_TOKEN_ENCRYPTION_KEY GITHUB_CLIENT_SECRET DISCORD_CLIENT_SECRET GOOGLE_CLIENT_SECRET DISCORD_BOT_TOKEN DB_PASSWORD; do
  value=$(grep "^$key=" backend/.env | cut -d= -f2-)
  [ -n "$value" ] && echo "$key: $(grep -cF "$value" all.log)"
done
```

## 5. Limits

- The PostgreSQL and Redis passwords are development values shared by
  `docker-compose.yml` and `.env.example`. They protect services that are
  not published on the host; a deployment outside a developer machine must
  change them (planned with SYS-K8S, where they come from cluster secrets).
- The secrets are in clear in `backend/.env` on the machine that runs the
  product, readable by its owner.
- Gitleaks finds secrets that look like secrets: a password without a
  recognizable shape can pass.
