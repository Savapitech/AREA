# OAuth 2.0 token lifecycle {#oauth_lifecycle}

[TOC]

## 1. Overview

AREA implements a generic OAuth 2.0 system allowing users to connect external
services without sharing their credentials with the application.

The implementation supports:

- OAuth 2.0 Authorization Code Flow.
- PKCE (Proof Key for Code Exchange).
- State validation and replay protection.
- Encrypted token storage.
- Automatic access token refresh.
- Detection of invalid or revoked authorizations.
- Concurrent refresh protection.
- Provider-side token revocation when supported.
- Local service disconnection.

OAuth connections are independent of AREA's JWT authentication system. The JWT
identifies the AREA user, while OAuth tokens authorize requests to external
services.

Google OpenID Connect sign-in, account creation and linking are documented
separately in @ref google_authentication.

Provider configurations are managed through `OAuthProviderRegistry`, allowing
services to be integrated without duplicating the authorization logic.

## 2. Architecture

The OAuth implementation is divided into independent components.

| Component | Responsibility |
| --------- | -------------- |
| `OAuthController` | Exposes connection, callback, listing and disconnection endpoints. |
| `OAuthService` | Orchestrates the OAuth authorization flow. |
| `OAuthProviderRegistry` | Registers and retrieves provider configurations. |
| `OAuthStateService` | Creates, validates and consumes temporary authorization states. |
| `OAuthTicketService` | Creates and consumes short-lived single-use tickets for mobile browser handoff. |
| `OAuthTokenService` | Exchanges authorization codes, refreshes tokens and handles revocation. |
| `OAuthConnectionService` | Manages persistent connections, token expiration and disconnection. |
| `OAuthTokenCipherService` | Encrypts and decrypts OAuth credentials. |
| `OAuthState` | Stores temporary authorization attempts and their originating client surface. |
| `OAuthTicket` | Stores single-use 60-second mobile browser handoff tickets. |
| `ServiceSubscription` | Stores persistent OAuth connections. |

The separation between these components keeps OAuth protocol operations,
database persistence and security mechanisms independent.

## 3. Authorization flow (issue #48)

### 3.1 Starting a connection

**Endpoint:**

```http
GET /oauth/:service/connect
Authorization: Bearer <AREA_JWT>
```

When a user requests a service connection, AREA:

1. Authenticates the user using the AREA JWT.
2. Retrieves the OAuth provider configuration.
3. Generates a cryptographically random `state`.
4. Generates a PKCE verifier and challenge when supported.
5. Stores the SHA-256 hash of the state in PostgreSQL.
6. Sets temporary HttpOnly cookies.
7. Returns the provider's authorization URL.

The frontend redirects the user to the external provider.

The web client and the API are served from different origins, so the browser
keeps the temporary cookies only when both sides allow credentials:

- the API enables CORS with `credentials: true`, for the origin of
  `FRONTEND_URL` only;
- the web client calls this endpoint with `credentials: 'include'`.

Without either of them, the browser drops the cookies and the callback fails
with `error=oauth`. The AREA JWT itself is never a cookie: it is sent in the
`Authorization` header.

### 3.2 State validation

The OAuth `state` protects against unauthorized callback association and request
forgery.

Each state is associated with:

- An AREA user.
- An OAuth service.
- An expiration timestamp.

States expire after 10 minutes. Only their SHA-256 hashes are persisted in the
`oauth_states` table.

During the callback, the stored state is consumed inside a PostgreSQL
transaction using a pessimistic write lock. A state can only be consumed once.

### 3.3 PKCE protection

PKCE protects the authorization code exchange.

AREA generates:

- **Code verifier:** A random secret stored temporarily in an HttpOnly cookie.
- **Code challenge:** A SHA-256-based transformation of the verifier sent to
  the provider.

The implementation uses the `S256` method.

When exchanging the authorization code, AREA sends the original verifier. The
provider verifies that it matches the previously received challenge.

This prevents an intercepted authorization code from being exchanged without
its associated verifier, provided the external service enforces PKCE correctly.

### 3.4 Authorization callback

**Endpoint:**

```http
GET /oauth/:service/callback?code=<CODE>&state=<STATE>
```

The callback performs the following operations:

1. Checks for OAuth authorization errors.
2. Validates the returned state against the browser cookie.
3. Validates the PKCE verifier when required.
4. Consumes the temporary state.
5. Exchanges the authorization code for OAuth tokens.
6. Encrypts the received credentials.
7. Saves the service subscription in PostgreSQL.
8. Clears the temporary OAuth cookies.
9. Redirects the browser to the services page of the web client:
   `FRONTEND_URL/services?connected=<service>` on success,
   `FRONTEND_URL/services?error=oauth` on any failure. The reason of a failure is
   logged by the server and never put in the URL.

The token exchange uses:

```text
grant_type=authorization_code
```

The callback only confirms a successful connection after the token storage
operation has completed.

Authorization codes, PKCE verifiers and tokens must never be logged.

### 3.5 Listing connections

**Endpoint:**

```http
GET /oauth/connections
Authorization: Bearer <AREA_JWT>
```

Returns every OAuth service of the server with the connection state of the
authenticated user. The services that can be connected come first, in
alphabetical order, then the ones that are not configured:

```json
[
  { "service": "github", "connected": true, "reconnectRequired": false, "available": true },
  { "service": "discord", "connected": false, "reconnectRequired": false, "available": false }
]
```

| Field | Meaning |
| ----- | ------- |
| `service` | Name of the OAuth service, as in `about.json`. |
| `connected` | The user has a stored connection for this service. |
| `reconnectRequired` | The stored authorization can no longer be refreshed (see section 5). The user must connect the service again. |
| `available` | `false` when the server cannot offer the connection: its client identifiers are not set or one of its URLs is not secure. |

The list comes from `OAuthProviderRegistry`, not from the database:

- a service of `about.json` that is missing from the list (`debug`, `logic`)
  needs no connection;
- a provider disabled at startup, because its client identifiers are not set or
  one of its URLs is not secure, is listed with `available: false`
  (`OAuthProviderRegistry.allUnavailable()`). The clients show it as not
  configured and never offer a connection that would fail. Without this, an
  unconfigured GitHub looked like a service that needs no connection.

Only `serviceName` and `reconnectRequired` are read from `service_subscriptions`,
and only the user's own rows. Tokens, even encrypted, are never loaded nor
returned.

### 3.6 Web client

The services page of the web client (`/services`) is built on these endpoints:

| State | Shown |
| ----- | ----- |
| Service missing from `GET /oauth/connections` | No connection needed. |
| `available: false` | Not configured on the server, no button. |
| `connected: false` | **Connect**: calls `GET /oauth/:service/connect`, then opens the returned URL. |
| `reconnectRequired: true` | **Reconnect**: same flow, the stored connection is updated. |
| `connected: true` | **Disconnect**: asks for confirmation, then calls `DELETE /oauth/:service`. |

After the provider, the callback redirects back to this page (section 3.4),
which shows a confirmation for `?connected=<service>` and an error for
`?error=oauth`.

### 3.7 Mobile client (issue #164)

Native mobile apps authenticate API calls with a `Bearer` JWT via HTTP clients
that do not share cookies with the system browser (`Chrome Custom Tabs` on
Android, `ASWebAuthenticationSession` on iOS), while embedded WebViews are
rejected by providers such as Google (RFC 8252).

To preserve the exact same `HttpOnly` cookie state and PKCE binding in the
system browser without exposing the AREA JWT in a URL:

1. The mobile app calls `GET /oauth/:service/connect?client=mobile` with its
   `Authorization: Bearer <AREA_JWT>` header.
2. The server verifies that the provider exists, creates a 60-second single-use
   ticket (stored only as a SHA-256 hash in `oauth_tickets`), and returns
   `{ "authorizationUrl": "<API_URL>/oauth/:service/start?ticket=<TICKET>" }`.
3. The mobile app opens this URL in the system browser and listens for the
   `area://` callback scheme.
4. `GET /oauth/:service/start?ticket=<TICKET>` atomically consumes the ticket
   under a pessimistic write lock, creates an `OAuthState` marked with
   `client = 'mobile'`, sets the `HttpOnly` `area_oauth_state`,
   `area_oauth_pkce` and `area_oauth_client` cookies directly in the system
   browser, and redirects (`302`) to the external provider.
5. `GET /oauth/:service/callback` validates the state and PKCE cookies in the
   system browser, exchanges the authorization code, clears the temporary
   cookies, and redirects to `MOBILE_OAUTH_REDIRECT_URL`
   (by default `area://oauth/callback`) with `connected` set to the service
   name, or `error=oauth` on failure.

`MOBILE_OAUTH_REDIRECT_URL` is configured solely on the server so client
requests can never supply an arbitrary redirect target.

## 4. Token storage

OAuth credentials are stored in the `service_subscriptions` PostgreSQL table.

| Field | Description |
| ----- | ----------- |
| `id` | Unique subscription identifier. |
| `user_id` | AREA user owning the connection. |
| `service_name` | Connected OAuth provider. |
| `access_token` | Encrypted access token. |
| `refresh_token` | Encrypted refresh token, when available. |
| `expires_at` | Access token expiration timestamp. |
| `reconnect_required` | Indicates whether the user must authorize the service again. |
| `created_at` | Subscription creation timestamp. |
| `updated_at` | Last modification timestamp. |

The combination `(user_id, service_name)` is unique.

### 4.1 Encryption

OAuth credentials are encrypted before being persisted.

`OAuthTokenCipherService` uses AES-256-GCM with:

- A 256-bit encryption key.
- A randomly generated 96-bit initialization vector.
- An authentication tag.
- A versioned ciphertext format.

Stored values follow this structure:

```text
v1.<iv>.<authentication_tag>.<ciphertext>
```

The encryption key is configured through:

```dotenv
OAUTH_TOKEN_ENCRYPTION_KEY=<64_HEXADECIMAL_CHARACTERS>
```

The key must never be committed to the repository. Losing the encryption key
makes previously stored credentials undecryptable.

The encryption implementation, key provisioning, key rotation procedure
and security guarantees are documented in @ref token_encryption.

### 4.2 Updating connections

When a user connects an external service:

- A new subscription is created if none exists.
- An existing subscription is updated when reconnecting.
- Tokens are encrypted before storage.
- `reconnectRequired` is reset to `false`.

Creating a subscription requires a single database save operation.

When a provider returns a replacement refresh token, AREA stores the new value.
When no replacement is returned, the existing refresh token is preserved.

## 5. Automatic token refresh (issue #49)

Access tokens generally have a limited lifetime.

Internal backend components retrieve credentials through:

```typescript
const accessToken =
  await oauthConnectionService.getValidAccessToken(
    userId,
    serviceName,
  );
```

This method ensures that workflows receive a usable access token without
managing OAuth refresh logic themselves.

### 5.1 Expiration handling

AREA checks the subscription's `expiresAt` field.

A token is considered close to expiration when its expiration timestamp is
within the next 60 seconds. This safety margin reduces the risk of a token
expiring between retrieval and the external API request.

When a token is still valid, AREA decrypts and returns it directly.

When refresh is required, AREA sends:

```text
grant_type=refresh_token
refresh_token=<CURRENT_REFRESH_TOKEN>
```

The provider may return:

```json
{
  "access_token": "NEW_ACCESS_TOKEN",
  "refresh_token": "NEW_REFRESH_TOKEN",
  "expires_in": 3600,
  "token_type": "Bearer"
}
```

The received credentials are encrypted and persisted before returning the new
access token.

A missing replacement refresh token does not automatically invalidate the
existing refresh token.

### 5.2 Concurrent refresh protection

Multiple AREA runners may use the same service connection simultaneously.
Without synchronization, two runners could attempt to refresh the same token.
Providers using refresh token rotation may invalidate the previous refresh
token after the first successful renewal.

To prevent this race condition, refresh operations are serialized per
subscription using PostgreSQL row-level locking.

The process is:

1. Open a database transaction.
2. Lock the subscription using `SELECT ... FOR UPDATE`.
3. Re-check the current expiration timestamp.
4. Return the existing token if another runner already refreshed it.
5. Otherwise, request new tokens from the provider.
6. Update the existing subscription by its ID.
7. Commit the transaction.

Refresh operations update existing subscriptions instead of calling the generic
connection creation method. This prevents a refresh from recreating a
connection that was deleted during a concurrent disconnection.

**Trade-off:** A row lock may be held during a network request. Provider
timeouts and database contention must therefore be monitored.

### 5.3 Invalid refresh grants

If a provider returns `invalid_grant` with HTTP status `400` or `401`, AREA
treats the authorization as no longer usable.

The subscription is marked:

```text
reconnect_required = true
```

The caller receives:

```http
409 Conflict
```

With the message:

```json
{
  "message": "OAuth service requires reconnection"
}
```

Subsequent requests detect this flag and avoid repeatedly attempting to refresh
an invalid grant. The flag is reset when the user successfully reconnects the
service.

### 5.4 Missing refresh tokens

If an access token has expired and no refresh token is available, AREA also
marks the subscription as requiring reconnection.

An expired access token must not be returned as if it were valid.

### 5.5 Provider failures

Not all refresh errors require reconnection.

| Provider response | AREA behavior |
| ----------------- | ------------- |
| Valid refresh response | Store and return new credentials. |
| Explicit `invalid_grant` (400/401) | Mark the connection as requiring reconnection. |
| Expired token without refresh token | Mark the connection as requiring reconnection. |
| Network error | Return a gateway error without changing the reconnect status. |
| Provider unavailable | Preserve the connection and return a gateway error. |
| Other OAuth error | Handle as a provider error unless a specific adapter defines another behavior. |

An HTTP `401` alone is not sufficient to conclude that the user revoked
authorization. The provider must explicitly return `invalid_grant`.


### 5.6 Access tokens refused by a service

A token can be refused while the server still believes it is valid: the user
revoked the application, or the provider gives tokens that never expire and no
refresh token. The refresh logic cannot see it, only a call to the service
answers `401`.

A node that receives it calls
`OAuthConnectionService.markReconnectRequired(userId, serviceName)`, which sets
`reconnect_required` on the connection, then fails with
`OAuthReconnectRequiredException`. From then on:

- `getValidAccessToken` throws the same exception before any call to the
  service;
- the polling skips the Actions of the service without an error, and logs it at
  the debug level;
- `GET /oauth/connections` reports `reconnectRequired: true`, and the clients
  offer to connect the service again;
- connecting again stores new tokens and clears the mark.

## 6. Token revocation and disconnection (issue #49)

### 6.1 Disconnect endpoint

```http
DELETE /oauth/:service
Authorization: Bearer <AREA_JWT>
```

The endpoint disconnects an external service belonging to the authenticated
AREA user.

### 6.2 Local disconnection

Local deletion must not depend on the availability of the external provider.

The disconnection process is:

1. Authenticate the AREA user.
2. Retrieve and lock the corresponding subscription.
3. Copy the encrypted credentials needed for possible revocation.
4. Delete the subscription from PostgreSQL.
5. Commit the transaction.
6. Attempt remote revocation when the provider supports it.

Local deletion uses the subscription ID and is scoped to the authenticated
user's connection. This prevents a concurrent refresh from recreating the
deleted subscription.

### 6.3 Remote revocation

If the provider declares a compatible `revocationUrl`, AREA attempts to revoke
the stored refresh and access tokens.

The standard revocation request uses:

```text
token=<TOKEN>
token_type_hint=refresh_token
```

Or:

```text
token=<TOKEN>
token_type_hint=access_token
```

The request also includes the provider's required client authentication.

Remote revocation occurs after the local deletion transaction has committed.

If remote revocation fails:

- The failure is logged.
- Token values are never included in the logs.
- The local connection remains deleted.
- The user can reconnect the service later.

**Important:** Local deletion does not guarantee that the token has been
invalidated by the external provider.

A persistent revocation retry mechanism would be necessary to guarantee further
attempts after failures or application restarts.

### 6.4 Missing providers

A provider may be removed from `OAuthProviderRegistry` while existing
subscriptions still reference it. In this situation, AREA must still allow the
user to disconnect.

When the provider is unavailable in the registry:

- Remote revocation is skipped.
- A warning is logged.
- Local credentials are deleted.

An unknown provider configuration must never prevent local deletion.

## 7. Provider compatibility

The OAuth implementation is designed to be provider-independent.

Provider configurations contain:

```typescript
interface OAuthProvider {
  name: string;
  authorizationUrl: string;
  tokenUrl: string;
  revocationUrl?: string;
  clientId: string;
  clientSecret?: string;
  redirectUri: string;
  scopes: string[];
  supportsPkce: boolean;
  authorizationParams?: Record<string, string>;
  tokenAuthMethod?: 'client_secret_post' | 'client_secret_basic';
  tokenRequestFormat?: 'form' | 'json';
}
```

Some providers require behavior that differs from standard OAuth requests. For
example, GitHub uses an application-token deletion endpoint requiring HTTP Basic
authentication rather than the standard OAuth revocation request format. Such
providers require dedicated adapters.

A provider that differs from the standard authorization and token requests
declares it with three optional fields. A provider that declares nothing gets
the standard behavior.

| Field | Default | Effect |
| ----- | ------- | ------ |
| `authorizationParams` | none | Extra query parameters of the authorization URL. They are set before `response_type`, `client_id`, `redirect_uri` and `state`, so a provider can never override them. |
| `tokenAuthMethod` | `client_secret_post` | `client_secret_post` sends `client_id` and `client_secret` in the request body. `client_secret_basic` sends them in an HTTP Basic header and keeps the secret out of the body. |
| `tokenRequestFormat` | `form` | Encoding of the token request body, for the exchange of the code and for the refresh: `application/x-www-form-urlencoded` or `application/json`. |

Notion uses all three. It requires `owner=user` in the authorization URL, and
HTTP Basic credentials with a JSON body at its token endpoint. It also has no
scopes (`scopes: []`) and no PKCE.

Provider-specific behavior is not implemented through hardcoded conditions in
the generic OAuth services: `OAuthTokenService` builds every token request from
these fields. A provider whose revocation differs still supplies its own
`revokeToken` function, as GitHub and Discord do.

## 8. Security

The implementation uses several security mechanisms.

| Mechanism | Purpose |
| --------- | ------- |
| AREA JWT | Authenticates users managing service connections. |
| OAuth state | Protects authorization callbacks. |
| SHA-256 state hashing | Prevents persistence of raw OAuth states. |
| PKCE S256 | Protects authorization code exchanges. |
| HttpOnly cookies | Prevents browser JavaScript from directly reading temporary OAuth secrets. The options are typed with Express `CookieOptions`, so a misspelled option such as `HttpOnly` is a compile error instead of being silently ignored. |
| CORS with credentials, one origin | Lets the web client receive the temporary cookies, and no other site. |
| SameSite=Lax | Provides additional cross-site request protection. |
| Generic callback errors | The callback redirects with `error=oauth` only. The reason is logged, never put in a URL. |
| AES-256-GCM | Encrypts stored OAuth credentials. |
| Single-use states | Prevents authorization state replay. |
| State expiration | Limits the lifetime of pending authorization attempts. |
| PostgreSQL row locking | Serializes concurrent refresh operations. |
| Transactional deletion | Prevents deleted connections from being recreated by refresh operations. |
| Provider request timeouts | Limits external request duration. |

Access tokens, refresh tokens, authorization codes and PKCE verifiers must never
appear in application logs.

Decrypted tokens must only be accessible to authorized backend components.

Production deployments must use HTTPS and protect encryption keys.

## 9. Testing

The OAuth implementation is tested using Jest. The previous HTTP mock provider
was removed from the application and replaced by unit tests. Provider responses
and persistence operations are simulated through Jest mocks.

### 9.1 Test files

| File | Tested functionality |
| ---- | -------------------- |
| `oauth.service.spec.ts` | Authorization URL generation, state handling and connection orchestration. |
| `oauth.state.service.spec.ts` | State creation, client surface persistence, validation, expiration and single-use behavior. |
| `oauth-ticket.service.spec.ts` | Single-use mobile handoff ticket creation, hashing, 60-second expiry and locked consumption. |
| `oauth-token.service.spec.ts` | Token exchange, refresh, PKCE validation, invalid grants and revocation. |
| `oauth-connection.service.spec.ts` | Encrypted storage, refresh, reconnection state, disconnection and listing of connections without tokens. |
| `oauth.controller.spec.ts` | Connection endpoints, callback handling and redirects, cookies, listing and disconnection. |
| `oauth-crypto.spec.ts` | Random state generation, hashing and PKCE utilities. |

### 9.2 Running tests

From the `backend` directory:

```sh
npm run test -- oauth --runInBand
npm run build
npm run lint
```

To check formatting:

```sh
npx prettier --check "src/oauth/**/*.ts"
```

Unit tests do not require a running OAuth provider.

Database concurrency guarantees must also be verified through integration tests
using a real PostgreSQL instance.

Important integration scenarios include:

- Two concurrent refresh requests for the same subscription.
- Refresh token rotation.
- Disconnection during an ongoing refresh.
- Invalid grants returned with HTTP 400 or 401.
- Missing provider configuration during disconnection.
- Failed remote revocation after successful local deletion.
- Reconnection after an invalid authorization.

## 10. Known limitations and future improvements

The following improvements remain relevant:

1. **Provider-specific adapters:** Support nonstandard authentication and
   revocation mechanisms, including GitHub.
2. **Automated key rotation:** The current implementation supports one active
   encryption key and a documented maintenance procedure. Automatic rotation
   and multi-key support remain possible future improvements
   (see @ref token_encryption).
3. **Integration tests:** Validate transaction locking and concurrent execution
   against PostgreSQL.
4. **Revocation retries:** Introduce a persistent mechanism for retrying failed
   remote revocations.
5. **Unknown expiration:** Define provider-specific behavior for tokens with no
   known expiration timestamp.
6. **Production monitoring:** Monitor refresh failures, network timeouts and
   database lock contention.

These improvements can be implemented without replacing the existing OAuth
architecture.

## 11. Summary

AREA provides a reusable OAuth 2.0 foundation for connecting external services.
The authorization flow uses state validation and PKCE to protect temporary
credentials. OAuth tokens are encrypted before storage in PostgreSQL.

Access tokens are refreshed automatically when they approach expiration.
Concurrent refresh operations are serialized to prevent refresh token rotation
conflicts. Invalid or revoked authorizations are marked as requiring
reconnection.

Disconnection removes local credentials independently of remote provider
availability, while attempting remote revocation whenever supported.

The architecture separates HTTP handling, provider communication, encryption
and persistence, allowing additional services to be integrated through the
shared OAuth infrastructure.
