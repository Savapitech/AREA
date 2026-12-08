# OAuth 2.0 — Token Lifecycle

Documentation for AREA backend OAuth connections (Sprint 2, issues #48, #49 and #50).

> **Repository location:** `docs/OAUTH.md` at the **root of AREA**, not in `backend/docs/`. Doxygen can include Markdown files as documentation pages when `MARKDOWN_SUPPORT = YES` and `docs` is included in `INPUT`.

## Overview

AREA uses a generic OAuth 2.0 Authorization Code flow to connect external services without asking users for their external service passwords. External OAuth credentials are separate from the AREA JWT used to authenticate a user. Provider configurations are resolved through `OAuthProviderRegistry` instead of hardcoding individual services.

The implementation covers authorization and callback handling, PKCE, one-time state validation, encrypted token storage, token refresh, and service disconnection.

## Components

| Component | Responsibility |
| --- | --- |
| `OAuthController` | Connect, callback and disconnect HTTP endpoints. |
| `OAuthService` | Orchestrates the authorization and disconnection flows. |
| `OAuthProviderRegistry` | Registers and resolves OAuth provider configurations. |
| `OAuthStateService` | Creates and consumes temporary one-time authorization states. |
| `OAuthTokenService` | Exchanges authorization codes, refreshes tokens, and requests revocation. |
| `OAuthConnectionService` | Persists service subscriptions and returns usable access tokens to internal services. |
| `OAuthTokenCipherService` | Encrypts and decrypts credentials at rest. |
| `OAuthState` | TypeORM entity for pending authorizations (`oauth_states`). |
| `ServiceSubscription` | TypeORM entity for persistent connections (`service_subscriptions`). |

## Authorization and callback — issue #48

### Start a connection

```http
GET /oauth/:service/connect
Authorization: Bearer <AREA_JWT>
```

The backend resolves the provider, generates a cryptographically random `state`, and generates a PKCE verifier when supported. It saves **only the SHA-256 hash** of the state with the requesting user, provider and ten-minute expiration. Temporary `HttpOnly`, `SameSite=Lax` cookies contain the state and PKCE verifier. The endpoint returns the provider's authorization URL for the frontend to use.

### Complete the callback

```http
GET /oauth/:service/callback?code=<CODE>&state=<STATE>
```

The backend validates the callback state against the browser cookie and checks for provider errors. For PKCE providers, it requires the original verifier. `OAuthStateService` consumes the database state **once**, inside a transaction with a pessimistic write lock. `OAuthTokenService` sends the code to the provider token endpoint using `grant_type=authorization_code` and the verifier when applicable.

The returned access token and optional refresh token are encrypted and saved to `service_subscriptions`. Temporary OAuth cookies are cleared. Authorization codes, verifiers and tokens must not be logged.

### PKCE

- **Code verifier:** random secret held temporarily in a browser `HttpOnly` cookie.
- **Code challenge:** SHA-256-derived value sent to the provider (`S256`).
- **Purpose:** an intercepted authorization code cannot be exchanged without its matching verifier, assuming the provider correctly enforces PKCE.

## Encrypted token storage

`service_subscriptions` stores `user_id`, `service_name`, `access_token`, `refresh_token`, `expires_at`, `created_at` and `updated_at`. The `(user_id, service_name)` pair is unique.

`OAuthTokenCipherService` uses AES-256-GCM and a fresh 12-byte IV for each encryption. Encrypted values follow this versioned format:

```text
v1.<base64url-iv>.<base64url-auth-tag>.<base64url-ciphertext>
```

Set `OAUTH_TOKEN_ENCRYPTION_KEY` to a **64-character hexadecimal string** (32 bytes). Do not commit the key or expose plaintext tokens in logs or API responses. Losing this key makes existing credentials undecryptable. Key rotation and centralized secret management belong to the shared SEC-CRYPTO work.

When a provider returns a replacement refresh token, it replaces the stored value. If no replacement is returned, the existing refresh token is preserved on update.

## Refresh before use — issue #49

Internal backend components should request credentials through:

```typescript
const accessToken = await oauthConnectionService.getValidAccessToken(
  userId,
  serviceName,
);
```

The service loads the subscription and checks `expiresAt`. If the access token expires in **more than 60 seconds**, it returns the decrypted token. If expiration is within 60 seconds, it decrypts the refresh token and sends a request to the provider token endpoint:

```text
grant_type=refresh_token
refresh_token=<CURRENT_REFRESH_TOKEN>
```

New credentials are encrypted and saved before the access token is returned. If there is no refresh token, or if refreshing fails, an error is returned rather than silently using an expired token.

**Current limitations:** An unknown (`null`) expiration is treated as not requiring refresh. Concurrent refresh requests are not serialized, which can cause problems with providers that rotate refresh tokens. Provider-specific authentication methods (such as HTTP Basic) may also require adaptation.

## Revocation and disconnection — issue #49

```http
DELETE /oauth/:service
Authorization: Bearer <AREA_JWT>
```

The endpoint operates on the authenticated user's subscription. If the provider declares an optional `revocationUrl`, AREA decrypts and attempts to revoke the refresh token and then the access token. After successful attempts, it removes the local subscription from PostgreSQL.

For providers without a revocation endpoint, AREA removes the local subscription, but **cannot guarantee provider-side invalidation**. If a remote revocation attempt fails, the current implementation preserves the local subscription for retry. A partial failure (one token revoked but another not) requires additional recovery handling.

## Security properties

| Mechanism | Purpose |
| --- | --- |
| AREA JWT guard | Restricts connection management to authenticated users. |
| OAuth `state` | Binds the callback to an initiated authorization attempt. |
| SHA-256 state hash | Avoids storing raw authorization states in PostgreSQL. |
| Single-use state with transaction lock | Reduces replay and concurrent-consumption risks. |
| PKCE `S256` | Protects authorization code exchange. |
| `HttpOnly`, `SameSite=Lax` cookies | Protect temporary authorization values from browser JavaScript and certain cross-site requests. |
| HTTPS provider URLs | Protects communication with external providers (localhost exception for development). |
| AES-256-GCM | Encrypts credentials at rest and detects ciphertext tampering. |
| Request timeout | Prevents indefinite waits on provider token endpoints. |

Production requires HTTPS, careful cookie settings, secret management and compatibility testing with each real provider.

## Tests

OAuth tests are written with Jest and mocked provider responses. The previous mock HTTP provider was removed from the runtime API.

| File | Tested behavior |
| --- | --- |
| `oauth.service.spec.ts` | Authorization URL, state, PKCE and orchestration. |
| `oauth.state.service.spec.ts` | State generation, expiration and single-use behavior. |
| `oauth-token.service.spec.ts` | Code exchange, refresh, PKCE and revocation. |
| `oauth-connection.service.spec.ts` | Encrypted persistence, expiration, refresh and disconnection. |
| `oauth.controller.spec.ts` | Cookies, callback and disconnect responses. |
| `oauth-crypto.spec.ts` | Random state, hashing and PKCE cryptographic helpers. |

From `backend/`:

```bash
npm run test -- oauth --runInBand
npm run build
npm run lint
```

These are unit tests; they do not replace integration tests with PostgreSQL transactions, browser cookies, real OAuth providers or concurrent refresh operations.

## Adding an OAuth provider

Register a configuration through `OAuthProviderRegistry`, for example:

```typescript
const provider: OAuthProvider = {
  name: 'example',
  authorizationUrl: 'https://example.com/oauth/authorize',
  tokenUrl: 'https://example.com/oauth/token',
  revocationUrl: 'https://example.com/oauth/revoke',
  clientId: '<FROM_CONFIGURATION>',
  clientSecret: '<FROM_SECRET_STORE>',
  redirectUri: 'https://area.example.com/oauth/example/callback',
  scopes: ['profile'],
  supportsPkce: true,
};
```

This is illustrative, not a real provider configuration. Actual credentials must come from secure configuration. Some providers use different client-authentication methods, scopes or token formats; accommodate those differences in provider-specific adapters rather than duplicating the shared flow.

## Known limitations and follow-up work

- Serialize concurrent token refreshes, especially for rotating refresh tokens.
- Support provider-specific client authentication and expiration semantics.
- Coordinate encryption key management and rotation with SEC-CRYPTO.
- Define recovery for partially successful revocations.
- Add PostgreSQL integration tests and tests against real supported OAuth providers.

## Doxygen integration

The file remains **Markdown**. It does not need to be renamed to `.dox`.

If the `Doxyfile` is at the repository root:

```ini
INPUT = backend/src docs
RECURSIVE = YES
MARKDOWN_SUPPORT = YES
FILE_PATTERNS = *.ts *.md
USE_MDFILE_AS_MAINPAGE = README.md
```

Keep existing `INPUT` and `FILE_PATTERNS` entries; append missing paths or extensions rather than replacing your project's configuration. `USE_MDFILE_AS_MAINPAGE` is optional and should be used only if appropriate for the current documentation layout.

If the `Doxyfile` is in another directory, adjust paths relative to its working directory. Then run `doxygen Doxyfile` from that directory.
