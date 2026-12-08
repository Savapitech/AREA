# OAuth 2.0 — Token Lifecycle Documentation

## 1. Overview

The AREA backend implements a generic OAuth 2.0 authorization system that allows users to connect external services without sharing their credentials with AREA.

The implementation supports:

- OAuth 2.0 Authorization Code Flow.
- PKCE (Proof Key for Code Exchange).
- State validation and replay protection.
- Secure token storage using AES-256-GCM encryption.
- Automatic access token refresh.
- Provider-side token revocation when supported.
- Local service disconnection.
- Unit testing with Jest.

The implementation is provider-independent. OAuth providers are registered through a central registry, allowing new services to be integrated without duplicating the authorization logic.

OAuth service connections are separate from AREA's own JWT authentication system.

## 2. Architecture

The OAuth implementation is organized into several components.

| Component | Responsibility |
|---|---|
| `OAuthController` | Exposes OAuth connection, callback and disconnection endpoints. |
| `OAuthService` | Coordinates the authorization flow and service connections. |
| `OAuthProviderRegistry` | Stores and retrieves OAuth provider configurations. |
| `OAuthStateService` | Creates, validates and consumes temporary authorization states. |
| `OAuthTokenService` | Exchanges authorization codes, refreshes tokens and requests revocation. |
| `OAuthConnectionService` | Manages stored service connections and token expiration. |
| `OAuthTokenCipherService` | Encrypts and decrypts OAuth credentials. |
| `OAuthState` | TypeORM entity for temporary authorization states. |
| `ServiceSubscription` | TypeORM entity for persistent service credentials. |

This separation keeps HTTP handling, OAuth protocol operations, database persistence and encryption independent.

## 3. Authorization Flow

### 3.1 Starting a connection

**Endpoint:**

`GET /oauth/:service/connect`

**Authentication:** AREA JWT required.

When an authenticated user requests a service connection, the backend:

1. Retrieves the requested provider from `OAuthProviderRegistry`.
2. Generates a cryptographically random OAuth state.
3. Generates a PKCE code verifier when supported.
4. Computes the corresponding PKCE code challenge.
5. Saves a hashed version of the state in PostgreSQL.
6. Sets temporary HttpOnly cookies for the state and PKCE verifier.
7. Returns the provider authorization URL.

The frontend uses the returned URL to redirect the user to the external provider.

### 3.2 State validation

The OAuth state protects the authorization flow against request forgery and incorrect callback association.

A random state is generated using Node.js cryptographic utilities.

Only its SHA-256 hash is persisted in the `oauth_states` table.

Each state is associated with:

- An AREA user.
- An OAuth service.
- An expiration timestamp.

States expire after 10 minutes.

When the provider redirects the user back to AREA, the backend compares the returned state with the temporary browser cookie.

The stored state is consumed inside a PostgreSQL transaction using a pessimistic write lock.

Once consumed, the state is deleted.

This prevents the same authorization state from being reused.

### 3.3 PKCE protection

PKCE adds protection against authorization code interception.

The backend generates two values:

**Code verifier:** A random secret temporarily stored in an HttpOnly cookie.

**Code challenge:** A SHA-256-based transformation of the verifier, sent to the authorization provider.

During token exchange, the backend sends the original verifier.

The provider verifies that it matches the previously received challenge.

The implementation uses the `S256` challenge method.

PKCE is enabled for providers declaring `supportsPkce: true`.

### 3.4 Authorization callback

**Endpoint:**

`GET /oauth/:service/callback`

After authorization, the provider redirects the user to AREA with an authorization code and state.

The backend:

1. Checks for OAuth authorization errors.
2. Validates the returned state against the browser cookie.
3. Validates the PKCE verifier when required.
4. Consumes the stored authorization state.
5. Exchanges the authorization code for OAuth tokens.
6. Encrypts the received credentials.
7. Saves or updates the service connection.
8. Clears temporary OAuth cookies.

The authorization code is exchanged using the provider's token endpoint with:

`grant_type=authorization_code`

Authorization codes are temporary and must not be reused.

## 4. Token Storage

OAuth credentials are stored in the existing PostgreSQL `service_subscriptions` table.

| Field | Description |
|---|---|
| `user_id` | AREA user owning the connection. |
| `service_name` | Connected OAuth provider. |
| `access_token` | Encrypted OAuth access token. |
| `refresh_token` | Encrypted OAuth refresh token, when available. |
| `expires_at` | Access token expiration timestamp. |
| `created_at` | Connection creation timestamp. |
| `updated_at` | Last update timestamp. |

A unique constraint on `(user_id, service_name)` prevents duplicate connections for the same user and service.

### 4.1 Encryption

Before persistence, OAuth tokens are encrypted using AES-256-GCM.

The encryption implementation uses:

- A 256-bit encryption key.
- A randomly generated 96-bit initialization vector.
- An authentication tag.
- A versioned ciphertext format.

Stored values follow this structure:

`v1.<iv>.<authentication_tag>.<ciphertext>`

The encryption key is provided through the environment variable:

`OAUTH_TOKEN_ENCRYPTION_KEY`

The key must contain 64 hexadecimal characters.

It must not be committed to the repository.

Encryption and decryption are handled by `OAuthTokenCipherService`.

### 4.2 Updating existing connections

When a user reconnects an existing service, `OAuthConnectionService` updates the stored credentials.

If the provider returns a new refresh token, the previous value is replaced.

If no replacement refresh token is returned, the existing refresh token is preserved.

This behavior is also used during token refresh.

## 5. Automatic Token Refresh

OAuth access tokens may expire after a limited period.

Before using a connected service, internal backend components can request a valid token through:

`OAuthConnectionService.getValidAccessToken(userId, serviceName)`

### 5.1 Expiration check

The method retrieves the user's service subscription from PostgreSQL.

If the access token remains valid, it is decrypted and returned.

If the token expires within the next 60 seconds, AREA attempts to refresh it.

The 60-second margin helps prevent tokens from expiring between retrieval and execution of an external API request.

### 5.2 Refresh request

When refresh is required, the backend:

1. Retrieves the encrypted refresh token.
2. Decrypts it.
3. Retrieves the OAuth provider configuration.
4. Sends a refresh request to the provider.
5. Receives the updated credentials.
6. Encrypts the new tokens.
7. Updates the existing service subscription.
8. Returns the refreshed access token.

The refresh request uses:

`grant_type=refresh_token`

The request includes the current refresh token and the provider's required client credentials.

### 5.3 Refresh failure

If no refresh token is available, the backend raises a conflict error.

If the provider rejects the refresh request or its token endpoint is unavailable, the operation fails without returning an expired token.

The user may need to authorize the service again.

**Current limitation:** Concurrent refresh operations are not yet serialized. Providers using rotating refresh tokens may require a database lock or another synchronization mechanism to prevent simultaneous refresh attempts.

## 6. Token Revocation and Disconnection

**Endpoint:**

`DELETE /oauth/:service`

**Authentication:** AREA JWT required.

This endpoint disconnects an external service belonging to the authenticated user.

### 6.1 Disconnection flow

The backend:

1. Authenticates the AREA user.
2. Retrieves the corresponding service subscription.
3. Retrieves the provider configuration.
4. Decrypts the stored tokens when revocation is supported.
5. Attempts to revoke the refresh token.
6. Attempts to revoke the access token.
7. Deletes the local subscription from PostgreSQL.

The provider's revocation endpoint is configured through the optional `revocationUrl` property.

### 6.2 Remote revocation

When the provider supports OAuth token revocation, `OAuthTokenService.revokeToken()` sends a request containing:

- The token to revoke.
- Its token type hint.
- The provider's required client credentials.

The request uses the provider's configured revocation endpoint.

If remote revocation fails, the current implementation preserves the local subscription so that disconnection can be retried.

### 6.3 Providers without revocation support

Some providers do not expose a compatible revocation endpoint.

In this case, AREA removes the local service subscription without performing remote revocation.

**Local deletion does not guarantee that the token has been invalidated by the provider.**

### 6.4 Local token deletion

Local disconnection removes the corresponding row from `service_subscriptions`.

Once removed, the backend no longer has the credentials needed to access that service through the user's AREA connection.

The user must repeat the authorization flow to reconnect.

## 7. Security Considerations

The implementation includes several security measures.

| Mechanism | Purpose |
|---|---|
| AREA JWT authentication | Restricts connection management to authenticated users. |
| OAuth state | Protects authorization callbacks against request forgery. |
| SHA-256 state hashing | Avoids persisting raw authorization states. |
| PKCE S256 | Protects authorization code exchanges. |
| HttpOnly cookies | Prevents browser JavaScript from directly reading temporary OAuth secrets. |
| SameSite cookies | Reduces certain cross-site request risks. |
| HTTPS provider URLs | Protects communication with external providers. |
| AES-256-GCM | Encrypts stored OAuth credentials. |
| Single-use states | Prevents state replay. |
| State expiration | Limits the lifetime of pending authorization attempts. |
| Token endpoint timeouts | Prevents requests from waiting indefinitely. |

Access tokens, refresh tokens, authorization codes and PKCE verifiers must never be written to application logs.

Decrypted access tokens must only be used by authorized backend components.

Production deployments must protect encryption keys and use HTTPS.

The current implementation should be integrated with the shared SEC-CRYPTO infrastructure for centralized key management and rotation.

## 8. Testing

The OAuth implementation is tested using Jest.

The mock OAuth provider previously exposed through HTTP endpoints has been replaced by automated unit tests.

External HTTP responses are simulated with Jest mocks.

### Test files

| Test file | Coverage |
|---|---|
| `oauth.service.spec.ts` | Authorization URL generation, state creation, PKCE and connection orchestration. |
| `oauth.state.service.spec.ts` | State generation, expiration, validation and single-use behavior. |
| `oauth-token.service.spec.ts` | Authorization code exchange, refresh, PKCE validation and revocation. |
| `oauth-connection.service.spec.ts` | Encrypted token persistence, expiration checks, refresh and disconnection. |
| `oauth.controller.spec.ts` | Authorization cookies, callbacks and disconnection responses. |
| `oauth-crypto.spec.ts` | Random state generation, hashing and PKCE cryptographic utilities. |

### Running tests

From the `backend` directory:

```bash
npm run test -- oauth --runInBand
```

To verify compilation:

```bash
npm run build
```

To check code quality:

```bash
npm run lint
```

Unit tests validate the application's behavior without requiring external OAuth providers or a running PostgreSQL instance.

They do not replace integration tests covering real provider responses, database transactions, browser cookies and concurrent requests.

## 9. Adding a New OAuth Provider

New OAuth services can be integrated through `OAuthProviderRegistry`.

Each provider defines its configuration using the `OAuthProvider` interface.

Example:

```typescript
const provider: OAuthProvider = {
  name: 'example',
  authorizationUrl: 'https://example.com/oauth/authorize',
  tokenUrl: 'https://example.com/oauth/token',
  revocationUrl: 'https://example.com/oauth/revoke',
  clientId: 'EXAMPLE_CLIENT_ID',
  clientSecret: 'EXAMPLE_CLIENT_SECRET',
  redirectUri: 'https://area.example.com/oauth/example/callback',
  scopes: ['profile'],
  supportsPkce: true,
};
```

This example is illustrative. Actual client credentials must come from secure configuration, not hardcoded source values.

A new provider must be registered before its OAuth endpoints can be used.

The shared OAuth services handle the authorization flow, token storage, refresh and disconnection.

Some providers require additional configuration, such as HTTP Basic client authentication, provider-specific scopes or nonstandard token responses.

These differences should be implemented through provider-specific adapters rather than duplicated authorization flows.

## 10. Known Limitations

The following improvements remain relevant before production use:

1. Protect refresh operations against concurrent requests, especially when providers rotate refresh tokens.
2. Support different OAuth client authentication methods according to provider requirements.
3. Define provider-specific handling for tokens without known expiration timestamps.
4. Add encryption key rotation and centralized secret management.
5. Improve recovery from partial revocation failures.
6. Add integration tests using real database transactions and supported OAuth providers.
7. Validate complete provider compatibility during service integration.

## 11. Summary

The AREA OAuth implementation provides a reusable foundation for connecting external services securely.

The authorization flow uses state validation and PKCE to protect temporary credentials.

OAuth tokens are encrypted before being persisted in PostgreSQL.

Access tokens can be refreshed automatically before expiration, allowing backend workflows to continue operating without requiring users to reconnect for every expired access token.

Service disconnection attempts remote token revocation when supported and removes the local credentials.

This architecture separates OAuth protocol handling from persistence and business logic, making it easier to integrate additional providers and extend the system in future sprints.
