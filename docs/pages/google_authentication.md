# Google OpenID Connect authentication {#google_authentication}

[TOC]

## 1. Scope and responsibilities

Issues #44, #45 and #46 implement the server flow, account creation and linking,
and the Google button and callback page in the web client.

Better Auth handles the Google authentication protocol. AREA owns the persistent
users in `users`, the associations in `external_identities`, and the access
tokens signed by the existing `JwtService`. Local password authentication and
`JwtAuthGuard` remain available.

Google sign-in is independent of the delegated service connections described in
@ref oauth_lifecycle. It does not connect Gmail or Google Calendar and does not
write Google service credentials into `service_subscriptions`. The AES-256-GCM
cipher described in @ref token_encryption applies to those delegated service
credentials, not to the temporary Better Auth session.

## 2. Configuration

| Setting | Location | Purpose |
| ------- | -------- | ------- |
| `GOOGLE_CLIENT_ID` | `backend/.env` | Identifier of the Google OAuth web client |
| `GOOGLE_CLIENT_SECRET` | `backend/.env` | Server-side client secret |
| `BETTER_AUTH_SECRET` | `backend/.env` | Protects Better Auth cookies and OAuth state; use a random value of at least 32 characters |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | `backend/.env` | PostgreSQL connection shared with TypeORM; Better Auth uses its own pool |
| `API_URL` | Public backend configuration | Public base URL used for the Google callback |
| `FRONTEND_URL` | Public frontend configuration | Trusted origin for browser requests and return URLs |
| `VITE_API_URL` | Frontend build configuration | Backend address used by the web client |

Create an OAuth client of type **Web application** in the existing Google Cloud
project. Configure the consent screen and the audience for the accounts used to
test the application. If the project restricts access to test users, add those
accounts to its audience.

For the default Docker Compose addresses:

| Google Cloud field | Local value |
| ------------------ | ----------- |
| Authorized JavaScript origin | `http://localhost:3001` |
| Authorized redirect URI | `http://localhost:3000/auth/oidc/callback/google` |

The provider redirect URI is the backend endpoint. The web return page is
`http://localhost:3001/google/callback`; it is passed to Better Auth as
`callbackURL` and `errorCallbackURL`. This frontend path avoids the development
proxy reserved for `/auth` in `frontend/vite.config.ts`.

Google credentials and `BETTER_AUTH_SECRET` are never frontend variables.
`make setup` generates `BETTER_AUTH_SECRET` with `openssl rand -hex 32` when
it is empty and preserves existing values in `backend/.env` (see @ref secrets).

Better Auth is initialized on the first Google request and reused afterwards.
Missing or blank settings, or a secret shorter than 32 characters, produce HTTP
503 on the Google endpoints. They do not prevent the backend from starting.
`/health` reports `oauth_google` as an optional dependency, including when it
is not configured. Configured providers are checked at most every 30 seconds.

After changing credentials, recreate the backend container so that it receives
the new environment. After source changes, rebuild the affected image:

```sh
docker compose up -d --build backend frontend
```

## 3. Architecture

| Component | Responsibility |
| --------- | -------------- |
| `backend/src/auth/google/google-auth.config.ts` | Configures Google, trusted origins, cookies and the five-minute session |
| `GoogleAuthService` | Lazily creates Better Auth and reads the verified Google identity |
| `GoogleAuthController` | Exposes the selected Better Auth routes, completion and explicit linking |
| `AuthService` | Resolves or creates the AREA user, links identities and signs AREA JWTs |
| `ExternalIdentity` | Uniquely associates `(provider, provider_user_id)` with an AREA user |
| `AuthProvider.loginWithToken` | Validates the AREA token through `/auth/me`, stores it and updates the web user |
| `LoginPage` | Starts Google sign-in and submits local credentials for explicit linking |
| `GoogleCallbackPage` | Completes sign-in, handles provider errors and offers local sign-in after HTTP 409 |

The browser sends Better Auth cookies with `credentials: 'include'`. AREA JWTs
use the `Authorization: Bearer ...` header. The web client stores an AREA JWT
under `access_token` in local storage only after `/auth/me` accepts it. The
callback URL does not carry an AREA JWT.

## 4. Login flow

1. An anonymous user selects **Continue with Google** on `/login`.
2. The client posts to `/auth/oidc/sign-in/social` with provider `google`, the
   frontend return URLs and `disableRedirect: true`.
3. Better Auth writes OAuth state cookies and returns an authorization URL.
   The frontend accepts only the origin `https://accounts.google.com` before
   navigating there.
4. Google returns to `/auth/oidc/callback/google`. Better Auth validates the
   authorization response and sets its temporary authentication cookies.
5. Better Auth redirects to the web page `/google/callback`.
6. The callback page waits for AREA session restoration, then posts once to
   `/auth/oidc/complete`. It does not read a token from the URL. A provider
   `error` parameter displays a translated error without calling completion.
7. AREA requires a verified Google email and selects the Google account
   belonging to the Better Auth session user. The external identifier is the
   provider account's `accountId`, not Better Auth's internal `user.id`.
8. AREA resolves or creates its user according to the rules below and returns
   its existing Bearer JWT format, valid for one hour.
9. The frontend calls `/auth/me` with that JWT, updates its authentication
   context and opens the home page.

The callback uses a ref to avoid duplicate completion requests during React
StrictMode effects and subsequent renders.

## 5. Account creation and linking rules

| Situation | Result |
| --------- | ------ |
| The Google provider identifier is already linked to a verified AREA user | Sign in as that AREA user, even if the Google email has changed |
| No identity is linked and the verified Google email is unknown to AREA | Create a passwordless AREA user, mark the email verified and create the Google identity |
| No identity is linked but an AREA user already has that email | HTTP 409; require explicit local sign-in before linking |
| The linked AREA user's email is not verified | HTTP 401; no AREA token |
| Explicit linking has a valid AREA JWT and a verified Google session | Link that Google identity to the JWT user |
| The same identity is linked again to the same AREA user | HTTP 204; preserve the association |
| The identity belongs to another AREA user | HTTP 409; preserve the original owner |

Matching email addresses alone never merge accounts. Explicit linking proves
access to both accounts and may link accounts with different email addresses.
The target AREA identifier comes from `JwtAuthGuard`, not from a request body.

New user creation and identity creation use the same TypeORM transaction.
If the identity cannot be saved, the transaction fails before any AREA JWT is
signed. PostgreSQL's unique constraints protect the user email and the pair
`(provider, provider_user_id)`.

When concurrent creation produces PostgreSQL error `23505`, AREA looks up the
Google identity again. It signs a token only for the user associated with that
same provider identifier; it does not fall back to email matching.

Explicit linking uses `INSERT ... ON CONFLICT DO NOTHING`, then verifies the
identity's owner. An existing association is never reassigned by this endpoint.

### Web linking flow

After completion returns HTTP 409, the callback page offers **Sign in to link
Google**. This passes `googleLinkPending` in React Router state to `/login`.
The page asks for local credentials and hides the Google button while linking.
After local sign-in and `/auth/me` succeed, it calls `/auth/oidc/link` with both
the AREA Bearer token and the Google cookies. It opens the home page only after
linking succeeds. A linking failure displays a separate error while keeping the
valid local AREA session.

`googleLinkPending` is only a frontend navigation flag. The backend still
validates both authentication proofs. The Google session may expire while the
user enters local credentials; in that case, restart the Google flow.

## 6. Endpoints and errors

| Method and path | Success | Main errors |
| --------------- | ------- | ----------- |
| `POST /auth/oidc/sign-in/social` | 200, authorization URL and cookies | Invalid provider/request or untrusted origin/return URL; 503 when configuration is absent |
| `GET /auth/oidc/callback/google` | 302, frontend redirect | Better Auth handles provider errors and invalid OAuth state; 503 when configuration is absent |
| `POST /auth/oidc/complete` | 201, AREA JWT | 401 for an invalid identity or unverified AREA user; 409 for explicit linking or an unresolved creation conflict; 503 when configuration is absent |
| `POST /auth/oidc/link` | 204, empty body | 401 for an invalid AREA JWT or Google identity; 409 for another owner; 503 when configuration is absent |

Only the selected Better Auth routes are exposed through the Nest controller.
Better Auth account-management endpoints such as `/link-social` are not mounted.

## 7. Verification

From `backend`:

```sh
npm run test -- --runInBand
npm run lint
```

From `frontend`, with its development dependencies installed:

```sh
npm run test
npm run lint
npm run build
```

| Test file | Coverage |
| --------- | -------- |
| `backend/src/auth/auth.google.spec.ts` | Creation rules, transaction failures, unique-conflict recovery and explicit linking |
| `backend/src/auth/google/google-auth.service.spec.ts` | Lazy PostgreSQL pool configuration, verified email and correct Google account selection |
| `backend/src/auth/google/google-auth-cleanup.service.spec.ts` | Periodic cleanup, SQL failure handling, overlapping sweeps and shutdown |
| `backend/src/auth/google/google-auth.controller.spec.ts` | HTTP forwarding, cookies, redirects, real AREA JWT guard and forged request fields |
| `frontend/src/pages/loginPage.test.tsx` | Local login, Google start, pending requests and unsafe authorization URLs |
| `frontend/src/pages/googleCallbackPage.test.tsx` | Completion, token validation, provider cancellation, StrictMode and explicit local linking |

The automated tests use synthetic values and mock Google requests and repository
operations. They simulate unique-constraint failures; they do not prove real
PostgreSQL locking or concurrent transaction behavior.

Manual tests performed on 2026-12-15 with Google and the local Docker stack:

| Scenario | Observed result |
| -------- | --------------- |
| Google identity already associated with a local test user | AREA JWT issued; `/auth/me` returned the expected user |
| Unknown Google identity and email | New verified passwordless user and one Google association |
| Existing local email without an association | HTTP 409 |
| Linking without an AREA token | HTTP 401 |
| Explicit linking with both authentication proofs | HTTP 204; subsequent Google sign-in returned the same AREA user |
| Linking an identity owned by another AREA user | HTTP 409 |
| Repeating a link to the same user | Two HTTP 204 responses; association inspected in PostgreSQL |
| Google button and callback in the Docker web client | Browser sign-in completed and opened the home page |
| Web linking after the existing-email conflict | Local sign-in linked Google and opened the home page; later Google sign-in reused the account |

These are local observations, not production deployment or provider-outage
tests. Never record Google client secrets, authorization codes, cookies or
access tokens in test evidence.

## 8. Current limits

- Better Auth persists its internal users, accounts, sessions and verification
  records in PostgreSQL, in `ba_users`, `ba_accounts`, `ba_sessions` and
  `ba_verifications`. TypeORM migrations create these tables; the application
  does not invoke the Better Auth migrator.
- Backend replicas share this database. Every replica must use the same
  `BETTER_AUTH_SECRET`, public URLs and Google OAuth configuration so that a
  flow can continue after a restart or on another replica.
- The temporary session and cookie cache are configured for five minutes. The
  implementation must not be used as a permanent AREA session mechanism.
- Expired database sessions and verification records are removed at startup
  and every hour. Cleanup failures are logged without connection details and
  retried at the next interval. Internal users and accounts remain persistent.
- Better Auth account records may contain provider tokens. Disabling the
  account cookie does not prevent database storage of those credentials.
- AREA logout removes its local token and authentication context. It does not
  sign the browser out of Google, revoke Google consent, or remove the persistent
  association. A subsequent Google sign-in can therefore be fast.
- The callback currently opens the home page after success; it does not restore
  a protected destination requested before the Google redirect.
