# AREA

[![CI](https://github.com/Savapitech/area/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Savapitech/area/actions/workflows/ci.yml?query=branch%3Amain)

AREA is an automation platform in the spirit of IFTTT and Zapier. A user
connects third party services, then builds workflows: an Action detected in
one service starts REActions in others, with conditions choosing the branch.

| Part | Folder | Stack |
| ---- | ------ | ----- |
| Application server and runners | `backend/` | NestJS, TypeORM, PostgreSQL, BullMQ on Redis |
| Web client, with the workflow builder | `frontend/` | React, Vite, React Flow |
| Mobile client | `mobile/` | Flutter (Android, iOS) |
| Developer documentation | `docs/` | Doxygen, published on <http://area.savalet.dev/> |

## Quick start

You need Docker with Compose, `make` and `openssl`.

```sh
make setup   # creates the .env files and generates the secrets
make up      # builds and starts the whole product
```

| What | Where |
| ---- | ----- |
| Web client | <http://localhost:3001> |
| API and its OpenAPI description | <http://localhost:3000/api/docs> |
| Services offered by the server | <http://localhost:3000/about.json> |
| Emails sent by the server (Mailpit) | <http://localhost:8025> |
| Android application, once built with `make apk` | <http://localhost:3001/client.apk> |

Create an account in the web client, then open the link of the email caught
by Mailpit to verify it. `make down` stops everything, the data stays in the
Docker volumes.

`make setup` never overwrites a value already set, so it can be run again
after pulling. It creates three files, all ignored by git:

| File | Read by | Content |
| ---- | ------- | ------- |
| `.env` | Docker Compose | Published ports, public addresses, number of runners |
| `backend/.env` | Server and runners | Database, queue, SMTP, secrets, OAuth applications |
| `frontend/.env` | `npm run dev` of the web client | Address of the server |

Every variable is described in the matching `.env.example`.

## Signing in with Google

Create a Google OAuth **Web application** client with redirect URI
`http://localhost:3000/auth/oidc/callback/google`. Set `GOOGLE_CLIENT_ID`,
`GOOGLE_CLIENT_SECRET` and a random `BETTER_AUTH_SECRET` of at least 32
characters in `backend/.env`, then rebuild and start:

```sh
docker compose up -d --build backend frontend
```

Select **Continue with Google** on the login page. An unknown email creates a
verified passwordless AREA account. If a local account already uses that email,
the client asks for its password before explicitly linking Google. Later sign-in
uses the saved association. Missing Google configuration leaves local login
available and returns HTTP 503 on Google endpoints.

The frontend return page is `/google/callback`; the provider redirect URI above
is the backend endpoint. Google sign-in does not connect Gmail or Calendar.
The current flow requires one backend instance because Better Auth's temporary
account state is in memory. Details and linking rules:
[Google authentication](docs/pages/google_authentication.md).

## Connecting third party services

GitHub and Discord are connected with OAuth 2.0. Without their client
identifiers the server still starts, and the services page shows them as
*not configured on the server*.

1. Create the applications:
   - GitHub: <https://github.com/settings/developers>, *New OAuth App*,
     callback `http://localhost:3000/oauth/github/callback`;
   - Discord: <https://discord.com/developers/applications>, *OAuth2* tab,
     redirect `http://localhost:3000/oauth/discord/callback`, and a bot in
     the *Bot* tab.
2. Fill `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `DISCORD_CLIENT_ID`,
   `DISCORD_CLIENT_SECRET` and `DISCORD_BOT_TOKEN` in `backend/.env`.
3. `make up` again, then *Services* in the web client.

Telegram uses a bot instead: create it with @BotFather, put its token in
`TELEGRAM_BOT_TOKEN`, and add the bot to the chats it reads or writes. The
chat IDs and the group settings are in the services page of the
documentation.

The callbacks follow the public address of the server: with another
`BACKEND_PORT` or `API_URL` in `.env`, change them on the provider too. The
OAuth cookies are `Secure`, so open the product through `localhost` or
HTTPS, not through a bare IP address in HTTP.

## Operation

| Container | Role |
| --------- | ---- |
| `backend` | HTTP API, hooks that detect the Actions, database migrations at start |
| `runner` | Executes the workflow runs taken from the queue |
| `frontend` | Web client, and the APK at `/client.apk` |
| `postgres` | Users, workflows, connections, runs |
| `redis` | Queue of the runs |
| `mailpit` | Catches the emails in development |
| `backup` | Dumps the database into `backups/` every hour |
| `client_mobile` | Builds the APK into the `apk` volume, then stops. Only with `make apk`. |

- **Logs:** `docker compose logs -f backend runner`.
- **More runners:** `RUNNER_REPLICAS=3` in `.env`, then `make up`. The runs
  executed at once by each runner are `RUNNER_CONCURRENCY` in `backend/.env`.
- **Hooks:** the Actions are checked every `POLL_INTERVAL_MS` (one minute by
  default). 10000 makes a demonstration faster.
- **Backups:** `make backup` dumps the database now, `make restore` puts
  the most recent dump back (`make restore BACKUP=backups/<file>` for
  another one). Keep `backend/.env` apart: the dumps need its
  `OAUTH_TOKEN_ENCRYPTION_KEY` to read the third party tokens.
- **Health:** `GET /health` reports the database, the queue, the runners,
  the hooks and the OAuth providers one by one, with HTTP 503 when a
  required one is down.
- **Manual run:** a workflow starting with the `debug.manual` Action is
  started with `POST /workflows/:id/runs`, or from the mobile client.

## Mobile client

Docker Compose builds the Android application and the web client serves it
at <http://localhost:3001/client.apk>:

```sh
make apk
```

It is not part of `make up`: the Android build tools exist for x86_64 Linux
only, so the build needs an x86_64 machine. On another machine Docker
emulates it, much more slowly. Until it is built, `/client.apk` answers 404.

The continuous integration also builds the APK on every contribution: it is
the `release-apk` artifact of the
[CI runs](https://github.com/Savapitech/area/actions/workflows/ci.yml). To
build it without Docker, with Flutter installed:

```sh
cd mobile && flutter build apk --release
```

The address of the server is set in the application, from the top bar. The
default is `http://10.0.2.2:3000` on the Android emulator, which is the
`localhost` of the computer, and `http://localhost:3000` elsewhere. A phone
needs the address of the computer on the network.

## Kubernetes

A stateless Helm chart for deploying AREA (backend, runner, web client,
in-memory Redis replication with Sentinel over a headless Service, single-run
migration Job, and TLS Ingress with optional `cert-manager` support) against an
external PostgreSQL database is in `k8s/`. Follow [k8s/README.md](k8s/README.md)
for deployment and troubleshooting steps.

## Public API

The OpenAPI description is served at `/api/docs` (and `/api/docs-json`), and
a test checks it matches the implementation. Every route except the first
ones below needs `Authorization: Bearer <token>`, the token returned by
`POST /auth/login`.

| Route | Purpose |
| ----- | ------- |
| `POST /auth/register`, `GET /auth/verify-email`, `POST /auth/login` | Account creation, email verification, login |
| `GET /about.json`, `GET /health` | Service catalogue, server state |
| `GET /auth/me` | The authenticated user |
| `GET /oauth/connections`, `GET /oauth/:service/connect`, `DELETE /oauth/:service` | Connected services |
| `GET`, `POST /workflows`, `GET`, `PATCH`, `DELETE /workflows/:id` | Workflows and their graph |
| `PATCH /workflows/:id/enable`, `PATCH /workflows/:id/disable` | Turning a workflow on and off |
| `GET`, `POST /workflows/:id/runs`, `GET /workflows/:id/runs/:runId` | Run history, manual run, what each node did |

## Development

| Part | Install | Checks run by the continuous integration |
| ---- | ------- | ---------------------------------------- |
| Server | `cd backend && npm ci` | `npm run lint`, `npm test`, `npm run build`, `npm run test:openapi` |
| Web | `cd frontend && npm ci` | `npm run lint`, `npm test`, `npm run build` |
| Mobile | `cd mobile && flutter pub get` | `flutter analyze`, `flutter test` |
| Docs | Doxygen | `make docs` |

How to work on the project and how to add a service, an Action, a REAction
or a node type: [HOWTOCONTRIBUTE.md](HOWTOCONTRIBUTE.md).

## Documentation

The developer documentation explains the architecture, the decisions and
their evidence: <http://area.savalet.dev/>. Build it locally with
`make docs`, it is written to `build/docs/html`.

## Team

Savinien (`savalet`), Titouan (`Titouanhct`), Arthur (`Arthur-gtr`) and Enzo
(`eiffis`). Who owns what is in the
[project organization](docs/pages/project_organization.md).

## License

AREA is free software under the [GNU General Public License, version 3](LICENSE).
The licenses of what it reuses are reviewed in the
[legal page](docs/pages/legal.md).
