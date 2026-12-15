# Licenses and legal {#legal}

[TOC]

This page answers four questions: under which license AREA itself is
distributed, whether the licenses of what we reuse allow what we do with it,
which terms the GitHub and Discord APIs impose, and which personal data the
product holds. It was written on 2026-12-13 from the lock files of the
repository, not from memory.

**Short answer.**

- Everything the product ships is under a permissive license (MIT, ISC, BSD,
  Apache 2.0 and similar). None of them is copyleft, so none forces us to
  publish our code under a given license. Their only obligation is to keep
  their copyright notices.
- One package of the server had no license at all; it was removed (section 3).
- **AREA is under the GNU GPL version 3** (section 2), compatible with every
  license we reuse.
- The product holds personal data: emails, password hashes, OAuth tokens and
  the content of the runs. It is protected, but a user cannot yet delete
  their account (section 6).

## 1. How the licenses were checked

| Part | Source | Packages checked |
| ---- | ------ | ---------------: |
| Server | `backend/package-lock.json`, field `license` of every package, and the `package.json` of the installed package when the field was missing | 927 installed, 221 shipped in the image |
| Web client | `frontend/package-lock.json`, same method | 317 installed, 38 shipped in the bundle |
| Mobile client | `mobile/pubspec.lock`, the `LICENSE` file of every package in the pub cache | 69 |
| Images, tools, fonts | Their official pages | Section 4 |

"Shipped" means the packages that are not development dependencies: the ones
that run in the product. Tools used only to build, test or lint (Jest,
Vite, ESLint, Prettier, TypeScript...) do not end up in what we deliver.

The check can be run again with
`npx license-checker --production --summary` in `backend/` and `frontend/`.

## 2. The license of AREA

AREA is free software under the **GNU General Public License, version 3 only**
(`GPL-3.0-only`), chosen by the team on 2026-12-13. The text is in `LICENSE`
at the root of the repository, and `backend/package.json` and
`frontend/package.json` declare it.

**What it allows.** Anyone may use, study, modify and redistribute AREA.

**What it requires.** Whoever distributes AREA, modified or not, as source or
as a built program such as the APK or the Docker images, must give it under
the same license, with its complete source code. A modified AREA stays free.

**What it does not cover.** Running a modified AREA as a website or an API,
without distributing it, does not oblige to publish the changes: that is the
difference with the AGPL.

**Compatibility with what we reuse.** Every license of section 3 lets its
code be part of a program under the GPL v3: MIT, MIT-0, ISC, BSD, 0BSD and
PSF 2.0, and Apache 2.0, which is compatible with version 3 of the GPL (not
with version 2). PostgreSQL, Redis and Mailpit run as separate programs, so
their licenses do not mix with ours. The Montserrat font, under the SIL Open
Font License, may be shipped with a program under any license.

## 3. What the product ships

### Server

| License | Packages shipped | Examples |
| ------- | ---------------: | -------- |
| MIT, MIT-0 | 186 | NestJS, TypeORM, BullMQ, ioredis, pg, bcrypt, class-validator, nodemailer (MIT-0) |
| ISC | 15 | Small utilities |
| Apache 2.0 | 9 | RxJS, reflect-metadata |
| BSD (2 and 3 clauses), 0BSD | 10 | qs, tslib |
| PSF 2.0 | 1 | argparse 3, a JavaScript port of the Python module, used by js-yaml for Swagger |
| **Total** | **221** | |

Two packages, busboy and streamsearch, declare MIT in an old format the
lock file does not read; their `package.json` and `LICENSE` say MIT.

**Removed on 2026-12-13.** `typeorm-ts-node-commonjs` was a development
dependency with no license (`UNLICENSED`): a third party wrapper, not part of
TypeORM, whose only content was a shell script running
`npx --yes -p typeorm`. Without a license we had no right to use it, and a
script that downloads and runs a package is a risk for the supply chain. It
was not used: the migration scripts call the TypeORM command line directly,
and TypeORM provides the same command itself.

### Web client

| License | Packages shipped | Examples |
| ------- | ---------------: | -------- |
| MIT | 28 | React, React Router, React Flow (`@xyflow/react`), i18next, openapi-fetch |
| ISC | 8 | Small utilities |
| BSD-3-Clause | 1 | |
| Apache 2.0 | 1 | |
| **Total** | **38** | |

The development tools include a few less common licenses: MPL 2.0
(lightningcss, used by Vite), CC-BY 4.0 (caniuse-lite, browser data),
Blue Oak 1.0 and Python 2.0. None of them is in the bundle served to users.

### Mobile client

| License | Packages | Examples |
| ------- | -------: | -------- |
| BSD (3 clauses mostly) | 64 | Flutter and its SDK packages, http, intl, flutter_secure_storage, google_fonts |
| Apache 2.0 | 3 | |
| MIT | 2 | cupertino_icons |
| **Total** | **69** | Development tools included |

Flutter gathers the `LICENSE` file of every package into the `NOTICES` of
the app at build time, which is how the obligation to keep the notices is met
on mobile.

### What these licenses ask of us

MIT, ISC, BSD and Apache 2.0 all allow using, modifying and distributing the
code, including in a closed product. They ask to keep their copyright notice
and license text with any copy. Apache 2.0 also asks to state the changes made
to its files, which we do not modify.

| Where the code is distributed | How the notices are kept |
| ----------------------------- | ------------------------ |
| Server image | Every package of `node_modules` keeps its `LICENSE` file |
| Mobile app | `NOTICES`, generated by Flutter |
| Web bundle | Not handled: the bundle does not carry a list of the licenses. To fix before the final delivery, by generating a third party notices file at build time. |

## 4. Images, tools and assets

| What | License | How we use it |
| ---- | ------- | ------------- |
| Node.js (`node:24` images) | MIT | Runs the server and serves the web client |
| PostgreSQL 17 | PostgreSQL License, permissive | Unmodified, as a separate container |
| Redis 8 | Choice of RSALv2, SSPLv1 or AGPLv3 | Unmodified, as a separate container. The obligations of the AGPL apply to a modified Redis offered over a network, and the restrictions of RSALv2 to selling Redis as a managed service; we do neither. |
| Mailpit | MIT | Development only, catches the emails |
| Trivy | Apache 2.0 | Continuous integration |
| Gitleaks | MIT | Continuous integration |
| Doxygen | GPL 2.0 | Builds this documentation; its license does not cover the documents it generates |
| doxygen-awesome-css | MIT | Theme of this documentation |
| Montserrat (mobile font) | SIL Open Font License 1.1 | Free to use in an app |
| Material Icons (mobile) | Apache 2.0 | Shipped with Flutter |

**Assets to replace.** The web client still carries files of the Vite
template: its favicon is the Vite logo, and `frontend/public/icons.svg`,
used nowhere, holds the logos of GitHub, Discord, X and Bluesky. Before the
final delivery the favicon must be our own, and any logo of GitHub or Discord
shown to users must follow their brand guidelines.

## 5. Terms of the third party APIs

AREA acts on GitHub and Discord in the name of its users, so it is bound by
the terms of both.

| Service | What we use | What their terms ask, and how we meet it |
| ------- | ----------- | ---------------------------------------- |
| GitHub | An OAuth App with the scope `repo`, its REST API | Respect the rate limits: Actions are polled every minute per workflow, with timeouts (see @ref hooks and @ref outgoing_calls). Act only for the user who connected: tokens are stored per user, encrypted, and revoked at GitHub when the user disconnects. |
| Discord | An application with the scopes `identify` and `bot`, its REST API | The [Developer Policy](https://support-dev.discord.com/hc/en-us/articles/8563934450327) asks not to act for a user or a server without their permission, never to give the data to data brokers or advertising networks, and to report a leak. A workflow only runs once its owner has created and enabled it; the data of Discord stays in our database and is never sold or shared. |

**Limit.** The scope `repo` gives read and write access to every repository
of the user, private ones included. It is the narrowest scope that lets our
REActions write to private repositories; a GitHub App with permissions per
repository would be narrower, and is a possible change for the final
product.

## 6. Personal data

AREA is built in France and holds data about its users, so the GDPR
applies as soon as real users have an account.

| Data | Why | Where | How long |
| ---- | --- | ----- | -------- |
| Email, password | Account and login | `users`; the password is hashed with bcrypt, never stored in clear | Until the account is deleted |
| Email verification codes | Confirm the email | `email_verification_tokens`, hashed | Until used or expired |
| Google provider identifier | Associate Google sign-in with an AREA user | `external_identities`; no Google password | Until the AREA user is deleted; see @ref google_authentication |
| Better Auth Google profile and provider account data | Complete Google sign-in | Backend process memory; not `service_subscriptions` | Internal records are lost on process restart; the browser session is configured for five minutes |
| OAuth tokens of GitHub and Discord | Act for the user | `service_subscriptions`, encrypted with AES-256-GCM (see @ref token_encryption) | Until the user disconnects the service; they are then deleted and revoked at the provider |
| Workflows | The automation of the user | `workflows`, `nodes`, `edges` | Until the user deletes them |
| Runs and their results | History of what ran | `runs`, `node_results`: may contain the content read from GitHub or Discord, an issue title or a message | Until the workflow is deleted |
| Copies of all of the above | Restore after an incident | `backups/`, one dump per hour | 48 hours by default (`BACKUP_KEEP`) |

**Third parties that receive data.** GitHub and Discord, only what the
workflows of the user send them. The mail server, the email address of the
user. Google receives browser requests during Google sign-in and returns the
verified identity to the backend (see @ref google_authentication). Google also
receives the IP address of a phone when the mobile app downloads the Montserrat
font on its first start (package `google_fonts`).

**Cookies and storage.** The server sets two cookies during an OAuth
connection, `area_oauth_state` and `area_oauth_pkce`, for 10 minutes, to
protect the connection. Google sign-in uses separate Better Auth cookies with
the prefix `area-google`, including OAuth state and a temporary session whose
lifetime and encrypted cache are configured for five minutes. The web client stores the access token in
`localStorage`, the mobile client in the secure storage of the phone. They
are all needed for the product to work and none of them tracks the user, so
no consent banner is needed. There is no analytics and no advertising.

**Protection.** Passwords are hashed, tokens are encrypted, no secret and no
token appears in the logs (see @ref secrets), every dependency is scanned
(see @ref dependency_scanning_selection), and deleting a user deletes all of
their data in cascade.

### What is missing

| Requirement | State | Plan |
| ----------- | ----- | ---- |
| Right to erasure | The database deletes everything in cascade, but no route lets a user delete their own account | Add `DELETE /users/me` and a button in both clients |
| Right of access and portability | No export | Add an export of the account, its workflows and its runs |
| Information | No privacy notice in the clients | Write one from this section and link it from the login screens |
| Limited retention | Runs are kept for the lifetime of their workflow | Delete the runs after a fixed time |
| Font downloaded from Google | The phone contacts Google on the first start | Ship the font file with the app and turn off the download |

None of these blocks the MVP, whose only users are the members of the
group. They have to be done before the product has other users.
