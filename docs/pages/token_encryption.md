# Token encryption and key management {#token_encryption}

[TOC]

## 1. Context

AREA allows users to connect third party services through OAuth 2.0.
These connections provide the application with access and refresh tokens,
which are required to execute Actions and REActions on behalf of users.

Unlike AREA authentication tokens, third party OAuth tokens grant access
to external resources. Depending on the permissions granted by the user,
these credentials may allow AREA to read personal information, send
messages or perform operations on external services.

A database disclosure must therefore not directly expose usable OAuth
credentials.

The SEC-CRYPTO feature addresses this requirement by encrypting delegated
OAuth tokens before persistence and authenticating them before use.

The OAuth authorization flow and token lifecycle are described in
@ref oauth_lifecycle.

### 1.1 Requirements

| Requirement | Issue |
| ----------- | ----- |
| Encrypt third party tokens with an authenticated cipher | #104 |
| Encrypt tokens before storage and decrypt them on use | #105 |
| Keep the encryption key outside the code and database | #106 |
| Document key provisioning and rotation | #106 |
| Reject altered encrypted credentials | #107 |
| Demonstrate encryption through database dump comparison | #107 |

## 2. Decision

AREA uses AES-256-GCM through the native Node.js `crypto` module.

Encryption is performed at the application level, before credentials
are sent to PostgreSQL.

| Component | Selected solution |
| --------- | ----------------- |
| Encryption algorithm | AES-256-GCM |
| Cryptographic library | Node.js `crypto` |
| Key size | 256 bits (32 bytes) |
| Initialization vector | 96 bits (12 bytes) |
| Authentication tag | 128 bits (16 bytes) |
| Binary encoding | Base64url |
| Key provisioning | Runtime environment variable |
| Storage | PostgreSQL, through TypeORM |

The implementation is centralized in `OAuthTokenCipherService`.

No additional cryptographic dependency is required.

### 2.1 Alternatives considered

| Solution | Reversible | Detects tampering | Suitable for AREA |
| -------- | ---------- | ----------------- | ----------------- |
| Plaintext storage | Yes | No | No |
| Base64 encoding | Yes | No | No |
| SHA-256 hashing | No | Not applicable | No |
| AES-256-CBC alone | Yes | No | No |
| AES-256-GCM | Yes | Yes | Yes |
| ChaCha20-Poly1305 | Yes | Yes | Yes |

Hashing is not suitable for delegated OAuth credentials because AREA
must recover the original token to communicate with external providers.

Base64 encoding only changes the representation of the data. It does
not provide confidentiality.

AES-CBC provides confidentiality but requires an additional authentication
mechanism to detect unauthorized modifications.

Both AES-GCM and ChaCha20-Poly1305 provide authenticated encryption.
AES-256-GCM was selected because it satisfies the project's requirements
and is directly supported by the Node.js runtime.

### 2.2 Rationale

- **Confidentiality:** database contents do not directly expose OAuth
  credentials when the encryption key remains secret.

- **Integrity:** the authentication tag allows the application to detect
  modifications to encrypted credentials.

- **Reversibility:** the original token can be recovered when an external
  API request requires it.

- **Separation of responsibilities:** PostgreSQL stores encrypted values
  without requiring access to the encryption key.

- **Limited dependencies:** the implementation relies on Node.js rather
  than introducing another cryptographic package.

## 3. Architecture

The encryption mechanism is independent of the OAuth protocol and
database persistence logic.

| Component | Responsibility |
| --------- | -------------- |
| `OAuthTokenService` | Exchanges authorization codes, refreshes tokens and communicates with provider token endpoints. |
| `OAuthConnectionService` | Controls credential persistence and retrieval. |
| `OAuthTokenCipherService` | Performs authenticated encryption and decryption. |
| `ServiceSubscription` | Represents a persistent service connection. |
| `ConfigService` | Provides the encryption key from the runtime configuration. |
| PostgreSQL | Stores encrypted credentials and subscription metadata. |

The cipher does not communicate with PostgreSQL or external providers.

The connection service coordinates encryption, persistence and token
usage without requiring callers to implement cryptographic operations.

### 3.1 Source files

The main implementation is located in:

```text
backend/src/oauth/
├── oauth-connection.service.ts
├── oauth-token.service.ts
└── security/
    ├── oauth-token-cipher.service.ts
    └── oauth-token-cipher.service.spec.ts
```

The persistence model is defined in:

```text
backend/src/connections/entities/service-subscription.entity.ts
```

## 4. Encryption mechanism

### 4.1 AES-256-GCM

AES is a symmetric encryption algorithm.

The same secret key is used to encrypt and decrypt data.

GCM (Galois/Counter Mode) is an authenticated encryption mode.
It provides both confidentiality and integrity.

The encryption operation produces:

- An encrypted representation of the original token.
- An authentication tag.

During decryption, the authentication tag is verified. If verification
fails, the encrypted credentials must be rejected.

### 4.2 Initialization vector

Every encryption operation generates a new 12-byte initialization
vector (IV) using:

```typescript
const iv = randomBytes(12);
```

The IV ensures that encrypting the same token twice with the same key
normally produces different encrypted values.

For example, encrypting the same plaintext twice produces two
independent payloads:

```text
Encryption 1:
    v1.<iv_1>.<tag_1>.<ciphertext_1>

Encryption 2:
    v1.<iv_2>.<tag_2>.<ciphertext_2>
```

Both payloads decrypt to the original token.

The IV is not secret and is stored alongside the ciphertext.

However, reusing an IV with the same AES-GCM key can compromise the
security of the encryption scheme. A fresh cryptographically random
IV is therefore generated for every encryption.

### 4.3 Authentication tag

AREA uses a 16-byte authentication tag.

The authentication tag allows the application to verify that the
encrypted payload has not been modified.

The authentication tag length is explicitly enforced during encryption
and decryption:

```typescript
const cipher = createCipheriv(
  'aes-256-gcm',
  key,
  iv,
  { authTagLength: 16 },
);
```

Shortened authentication tags are rejected.

The authentication tag is not a secret and can be stored in PostgreSQL
alongside the ciphertext.

### 4.4 Stored payload format

Encrypted tokens are represented using the following format:

```text
v1.<iv>.<authentication_tag>.<ciphertext>
```

| Component | Description | Secret |
| --------- | ----------- | ------ |
| `v1` | Version of the encrypted payload format | No |
| `iv` | Base64url-encoded initialization vector | No |
| `authentication_tag` | Base64url-encoded authentication tag | No |
| `ciphertext` | Base64url-encoded encrypted token | No |
| Encryption key | Required to recover the original token | Yes |

Base64url allows binary cryptographic values to be stored in text
columns without requiring a separate binary database representation.

Base64url is only an encoding mechanism. The confidentiality of the
token is provided by AES-256-GCM.

The `v1` prefix identifies the payload format. It does not identify
the encryption key used to produce the payload.

This distinction is important during key rotation.

## 5. Token lifecycle

### 5.1 Encryption on write

OAuth tokens received from external providers are initially available
as plaintext in the application process.

Before persistence, `OAuthConnectionService.saveTokens()` encrypts the
access token and, when available, the refresh token.

```text
External OAuth provider
          |
          v
   Plaintext tokens
          |
          v
OAuthConnectionService
          |
          v
OAuthTokenCipherService
          |
          v
   Encrypted tokens
          |
          v
      PostgreSQL
```

This operation applies to:

- The creation of a new service subscription.
- The reconnection of an existing service.
- The replacement of existing credentials.

If the provider does not issue a replacement refresh token, the
previously encrypted refresh token is preserved.

An already encrypted refresh token must not be encrypted a second time.

### 5.2 Decryption on use

Internal components retrieve usable access tokens through
`OAuthConnectionService.getValidAccessToken()`.

```typescript
const accessToken =
  await oauthConnectionService.getValidAccessToken(
    userId,
    serviceName,
  );
```

The connection service retrieves the appropriate subscription and
checks whether its access token requires refresh.

If the access token is still valid, the service decrypts it and returns
the original value to the authorized internal caller.

```text
      PostgreSQL
          |
          v
   Encrypted token
          |
          v
OAuthConnectionService
          |
          v
OAuthTokenCipherService
          |
          v
   Plaintext token
          |
          v
     External API
```

Plaintext tokens must remain restricted to the application components
that require them.

They must never be returned by public API endpoints or included in
application logs.

### 5.3 Token refresh

When an access token requires refresh, AREA:

1. Retrieves the encrypted refresh token.
2. Decrypts it using the configured encryption key.
3. Sends the original refresh token to the external provider.
4. Receives the replacement access token.
5. Encrypts the replacement credentials.
6. Updates the service subscription in PostgreSQL.
7. Returns the usable access token to the internal caller.

When the provider does not return a replacement refresh token, the
existing encrypted refresh token is preserved.

The refresh operation uses a PostgreSQL row lock to serialize concurrent
refresh attempts.

See @ref oauth_lifecycle for additional information about expiration
handling and concurrent refresh protection.

### 5.4 Token revocation

When an external service is disconnected, AREA may attempt to revoke
its credentials through the provider's revocation endpoint.

The credentials are decrypted only when remote revocation is required.

If decryption fails, the corrupted token is not sent to the provider.
The remote revocation attempt fails without exposing the token.

Local disconnection and remote revocation are independent operations.
Removing a local subscription does not guarantee that the associated
provider credentials have been revoked.

## 6. Key provisioning

### 6.1 Key generation

The encryption key must contain 32 cryptographically random bytes.

For a new installation, generate a key using:

```sh
openssl rand -hex 32
```

The command produces 64 hexadecimal characters representing a 256-bit
key.

The key must not be derived from an ordinary password, an application
name or a predictable value.

Each independent deployment should use its own encryption key.

### 6.2 Local development

For local development, the encryption key is supplied through the
following environment variable in `backend/.env`:

```dotenv
OAUTH_TOKEN_ENCRYPTION_KEY=<generated_key>
```

The actual environment file must remain outside Git.

The committed `backend/.env.example` contains an empty placeholder:

```dotenv
# Generate a unique encryption key with: openssl rand -hex 32
OAUTH_TOKEN_ENCRYPTION_KEY=
```

A valid demonstration key must not be provided in the example file.
Otherwise, copying the example configuration could cause multiple
installations to use the same publicly known key.

A new key must only be generated for a fresh installation or as part
of a controlled key rotation.

Generating a new key at every application startup would make
previously encrypted credentials unreadable.

### 6.3 Docker Compose

Docker Compose supplies the backend configuration at runtime through
the environment file.

```yaml
env_file: "backend/.env"
```

The backend and runner services receive their runtime configuration
without requiring the encryption key to be embedded in the Docker image.

The encryption key must not be supplied through Docker build arguments
or committed Dockerfile environment instructions.

Environment files containing secrets must also be excluded from the
Docker build context.

### 6.4 Production environments

For production deployments, the encryption key should be provisioned
through a dedicated secret management mechanism.

Possible deployment mechanisms include:

- A Kubernetes Secret with appropriate access restrictions and
  encryption at rest.
- HashiCorp Vault.
- A cloud secret manager.
- A protected runtime environment file.

These are provisioning options. The current implementation does not
require or directly integrate an external secret management platform.

Every application instance that encrypts or decrypts credentials from
the same database must receive the same active encryption key.

Independent environments, such as development, testing and production,
should use separate keys.

### 6.5 Startup validation

`OAuthTokenCipherService` retrieves its key through `ConfigService`.

The supplied value must match the following format:

```text
^[0-9a-fA-F]{64}$
```

The application rejects missing, empty or incorrectly formatted
encryption keys.

| Configuration | Expected behavior |
| ------------- | ----------------- |
| Valid 256-bit hexadecimal key | Cipher initializes successfully |
| Missing key | Initialization fails |
| Empty key | Initialization fails |
| Incorrect key length | Initialization fails |
| Non-hexadecimal characters | Initialization fails |

There is no default encryption key.

This fail-closed behavior prevents the application from starting with
an invalid cryptographic configuration.

Startup validation checks the key format. It does not prove that the
configured key matches the key previously used to encrypt credentials
in PostgreSQL.

### 6.6 Secret exposure prevention

The encryption key must never be stored in:

- Source files or Git history.
- PostgreSQL tables.
- Database dumps.
- Docker images or image build arguments.
- Frontend or mobile application configurations.
- Application logs.
- Test reports or documentation examples.

Automated tests generate temporary random keys independently of the
production configuration.

Repository secret scanning provides an additional protection against
accidental secret publication.

Secret scanning does not replace correct key provisioning or access
control.

## 7. Ciphertext integrity

### 7.1 Authenticated decryption

During decryption, AREA reconstructs the AES-GCM decipher using the
configured key and the stored initialization vector.

The authentication tag is then supplied to the decipher.

```typescript
decipher.setAuthTag(tag);
```

The final authentication check occurs when:

```typescript
decipher.final();
```

is executed.

If authentication fails, the operation throws an exception.

Although the decipher may internally process bytes before this
authentication step, AREA does not return plaintext until the entire
decryption operation has completed successfully.

### 7.2 Payload validation

Before attempting authenticated decryption, the implementation checks:

- The supported payload version.
- The exact number of payload components.
- The validity of each base64url component.
- The 12-byte IV length.
- The 16-byte authentication tag length.
- The presence of ciphertext.

Malformed payloads are rejected before they can be used as credentials.

### 7.3 Tampering detection

Consider an encrypted token stored in PostgreSQL.

```text
Original ciphertext:
    10110110 01100101 ...

Modified ciphertext:
    10110111 01100101 ...
```

Only one bit of the first byte has been changed.

The encrypted payload still has a valid structure, but its original
authentication tag no longer authenticates the modified ciphertext.

Decryption therefore fails.

AREA reports a generic error:

```text
OAuth token decryption failed
```

The application must not attempt to recover unauthenticated plaintext
or use the corrupted credentials.

### 7.4 Failure behavior

| Modification | Expected behavior |
| ------------ | ----------------- |
| Ciphertext byte modified | Rejected |
| Authentication tag modified | Rejected |
| Authentication tag truncated | Rejected |
| Initialization vector modified | Rejected |
| Incorrect encryption key | Rejected |
| Unsupported payload version | Rejected |
| Malformed base64url component | Rejected |
| Additional payload component | Rejected |
| Plaintext supplied as ciphertext | Rejected |

Error messages must not disclose the encryption key, the original token
or the encrypted payload.

## 8. Key rotation

### 8.1 Why rotate the encryption key?

Key rotation consists of replacing the encryption key used to protect
stored credentials.

Rotation may be required because of:

- An organization's security policy.
- A suspected key exposure.
- A change in the deployment infrastructure.
- An administrative security decision.

Encryption key rotation is different from OAuth token refresh.

| Operation | Purpose |
| --------- | ------- |
| OAuth token refresh | Obtains new credentials from an external provider |
| Encryption key rotation | Changes the key protecting locally stored credentials |

Refreshing an OAuth token does not rotate the encryption key.

### 8.2 Current implementation

AREA currently supports one active encryption key.

The key is loaded when `OAuthTokenCipherService` is initialized.

There is no automatic key rotation mechanism, key identifier or
multi-key decryption system in the current implementation.

Consequently, changing `OAUTH_TOKEN_ENCRYPTION_KEY` does not automatically
re-encrypt credentials already stored in PostgreSQL.

Existing credentials must either be re-encrypted using the new key
or replaced through a new OAuth authorization.

### 8.3 What happens to previously encrypted data?

Consider two encryption keys:

```text
K_old = original encryption key
K_new = replacement encryption key
```

A token encrypted using `K_old` can only be authenticated and decrypted
using that key, except with negligible cryptographic probability.

```text
Encrypt(token, K_old)
          |
          v
     Ciphertext
          |
          +---- Decrypt(K_old) --> Success
          |
          +---- Decrypt(K_new) --> Authentication failure
```

Replacing the environment variable alone therefore breaks access to
credentials encrypted with the previous key.

The old ciphertext remains unchanged in PostgreSQL.

The correct migration process is:

```text
Old ciphertext
      |
      v
Decrypt using K_old
      |
      v
Original token in memory
      |
      v
Encrypt using K_new
      |
      v
New ciphertext
```

The original OAuth token does not need to change during a routine
encryption key rotation, provided it has not been compromised or revoked.

### 8.4 Rotation while preserving existing connections

A controlled maintenance operation is required to rotate the key
without forcing every user to reconnect their external services.

The following procedure defines how this operation must be performed.
An automated migration command is not currently implemented.

#### Preparation

1. Stop the backend, runners and any other process that reads or writes
   delegated OAuth credentials.

2. Create a protected PostgreSQL backup.

3. Record which encryption key is associated with that backup.

4. Retain the current encryption key in a secure location.

5. Generate a new 256-bit encryption key.

#### Credential migration

A maintenance utility must instantiate two independent cipher instances:

| Cipher instance | Key | Responsibility |
| --------------- | --- | -------------- |
| Old cipher | `K_old` | Authenticate and decrypt existing credentials |
| New cipher | `K_new` | Encrypt replacement credentials |

For each service subscription, the utility must:

1. Authenticate and decrypt the stored access token using `K_old`.

2. Authenticate and decrypt the refresh token, when available.

3. Encrypt both credentials using `K_new`.

4. Generate a fresh IV for each encryption.

5. Verify the replacement ciphertext using `K_new`.

6. Update the subscription with the new encrypted values.

For the current project scale, the migration should be performed
inside a single PostgreSQL transaction.

If any credential cannot be authenticated, decrypted or re-encrypted
successfully, the transaction must be rolled back.

Plaintext credentials must remain in process memory and must not be
written to intermediate files or logs.

#### Deployment

After successful migration:

1. Commit the database transaction.

2. Replace the active encryption key in the runtime secret configuration.

3. Ensure every backend and runner instance receives the new key.

4. Recreate or restart the application processes as appropriate.

5. Verify that migrated credentials can be decrypted.

6. Verify external service connectivity using a controlled test.

7. Resume normal workflow execution.

Under Docker Compose, changing `backend/.env` requires recreating the
affected containers so that they receive the updated environment.

Simply restarting an existing container does not reload its environment
configuration.

### 8.5 Rollback

A rollback must preserve consistency between the database and its
associated encryption key.

| Failure | Recovery |
| ------- | -------- |
| Migration fails before commit | Roll back the transaction and retain the old key |
| Migration succeeds but deployment fails | Keep the migrated database and complete deployment with the new key |
| Original database must be restored | Restore the pre-rotation backup together with its associated old key |
| New key is unavailable | Restore a consistent database and key pair, or require reauthorization |

An application must not resume normal operation with a database
containing credentials encrypted under an incompatible key.

Restoring a previous database backup may discard changes made after
that backup. Keeping the application stopped throughout maintenance
limits this risk.

### 8.6 Rotation without preserving connections

For disposable development environments, a simpler approach may be
acceptable.

Existing provider credentials can be revoked where supported, and
the corresponding local service subscriptions removed.

The encryption key can then be replaced, after which users reconnect
their external services.

This approach avoids credential re-encryption but interrupts existing
service connections.

It is not suitable when preserving user authorizations is required.

### 8.7 Key compromise

A compromised encryption key must be treated differently from a routine
rotation.

An attacker who obtained both the key and a database copy may already
have recovered the original OAuth tokens.

Re-encrypting the current database does not invalidate previously
disclosed credentials.

The recommended recovery procedure is:

1. Restrict access to the compromised deployment.
2. Identify the affected databases, backups and credentials.
3. Revoke affected credentials through their external providers.
4. Generate and provision a new encryption key.
5. Remove or replace affected local subscriptions.
6. Require users to reconnect their services.
7. Investigate how the original key was exposed.

The compromised key must never be used for new encryption operations.

Removing a key from the current Git revision is not sufficient if
that key was previously committed to repository history.

### 8.8 Key loss

If the original encryption key is permanently lost, credentials
encrypted with that key cannot practically be recovered.

There is no plaintext fallback or recovery password.

Affected users must authorize their external services again.

Keeping a database backup without its associated encryption key is
therefore insufficient to recover delegated OAuth connections.

## 9. Database backups

Application-level encryption protects OAuth credentials in PostgreSQL
dumps as long as the corresponding encryption key remains secret.

A dump contains encrypted payloads rather than the original
access and refresh tokens.

However, restoring those credentials requires the key that was active
when they were encrypted.

| Backup | Required key |
| ------ | ------------ |
| Backup created before rotation | Previous encryption key |
| Backup created after completed rotation | New encryption key |

Previous encryption keys must be retained securely for as long as
backups requiring them must remain recoverable.

Encryption keys and database backups should be protected separately.

A key may be retired when no retained database backup requires it,
subject to the organization's retention policy.

Compromised keys and backups requiring them must be handled through
the incident recovery procedure rather than ordinary key retention.

This requirement must also be considered by the SYS-BACKUP feature.

## 10. Tests and evidence

The encryption mechanism is tested at both the cryptographic and
database persistence levels.

### 10.1 Cryptographic unit tests

The tests use the real Node.js cryptographic implementation.

They do not mock encryption or decryption.

Temporary encryption keys are randomly generated for the tests.

From `backend/`, run:

```sh
npm run test -- oauth-token-cipher --runInBand
```

| Tested behavior | Expected result |
| --------------- | --------------- |
| Access token round trip | Original token recovered |
| Refresh token round trip | Original token recovered |
| Plaintext absence | Original token not present in payload |
| Fresh initialization vectors | Different encrypted payloads |
| Payload format | Correct version, IV and tag sizes |
| Modified ciphertext | Rejected |
| Modified authentication tag | Rejected |
| Modified initialization vector | Rejected |
| Truncated authentication tag | Rejected |
| Incorrect encryption key | Rejected |
| Another instance with the same key | Successful decryption |
| Plaintext input to decrypt | Rejected |
| Unsupported version | Rejected |
| Additional payload components | Rejected |
| Malformed base64url | Rejected |
| Incorrect key length | Rejected |
| Non-hexadecimal key | Rejected |
| Empty key | Rejected |

All 18 cryptographic unit tests passed during development.

### 10.2 Single-byte tampering test

The tampering test first encrypts a valid token.

It then decodes the ciphertext component and modifies one bit of its
first byte:

```typescript
const parts = encrypted.split('.');

const ciphertext = Buffer.from(
  parts[3],
  'base64url',
);

ciphertext[0] ^= 0x01;

parts[3] = ciphertext.toString('base64url');

expect(() => cipher.decrypt(parts.join('.'))).toThrow(
  'OAuth token decryption failed',
);
```

The modified payload keeps its original structure, IV and
authentication tag.

The failure therefore demonstrates authenticated encryption rather
than simple payload format validation.

### 10.3 Persistence integration test

The integration test uses:

- A real PostgreSQL database.
- The project's TypeORM migrations.
- The actual `OAuthConnectionService`.
- The actual `OAuthTokenCipherService`.
- Synthetic OAuth credentials.
- An independently generated encryption key.

The script creates an isolated test database.

It does not modify existing AREA users or service connections.

No request is sent to a real external OAuth provider.

From the repository root, run:

```sh
docker compose up -d --build backend
./backend/test/token-encryption.sh
```

The test performs the following operations:

1. Creates an isolated PostgreSQL database.

2. Applies the AREA database migrations.

3. Inserts synthetic plaintext credentials as a baseline.

4. Produces a PostgreSQL dump before encryption.

5. Stores credentials through the actual connection service.

6. Verifies that both inserted and updated credentials are encrypted.

7. Retrieves an access token through the connection service.

8. Modifies one byte of a stored ciphertext in PostgreSQL.

9. Verifies that the corrupted credential is rejected.

10. Restores the original encrypted value.

11. Produces a PostgreSQL dump after encryption.

12. Checks that the original plaintext credentials are absent.

13. Removes the temporary database.

The plaintext insertion exists exclusively to demonstrate the
difference between unencrypted and encrypted persistence.

It is not part of the production token lifecycle.

### 10.4 Database dump comparison

Before encryption, the synthetic credentials are directly readable:

```text
access_token:
    area_demo_access_token

refresh_token:
    area_demo_refresh_token
```

After encryption, PostgreSQL contains versioned encrypted payloads:

```text
access_token:
    v1.<iv>.<tag>.<ciphertext>

refresh_token:
    v1.<iv>.<tag>.<ciphertext>
```

| Verification | Before encryption | After encryption |
| ------------ | ----------------- | ---------------- |
| Original access token visible | Yes | No |
| Original refresh token visible | Yes | No |
| Authenticated ciphertext | No | Yes |
| Encryption key included in token storage | No | No |

The script retains the comparison dumps and test logs in a temporary
directory for inspection.

Only synthetic credentials are used for this demonstration.

The successful integration test confirms that credentials are encrypted
before persistence, recovered through the connection service and
rejected after ciphertext modification.

The comparison demonstrates protection of the tested OAuth token fields.
It does not establish that every unrelated database field is free of
sensitive information.

### 10.5 Regression tests

From `backend/`, run:

```sh
npm run test -- oauth --runInBand
npm run test -- --runInBand
npm run build
npm run lint
```

The OpenAPI contract tests also use an independently generated
encryption key.

Production encryption keys are not required to run the test suite.

## 11. Security guarantees and limitations

### 11.1 Protected scenarios

The encryption mechanism protects delegated credentials against direct
disclosure when an attacker obtains database contents but does not
possess the encryption key.

| Scenario | Protection |
| -------- | ---------- |
| PostgreSQL dump disclosure without the key | Confidentiality |
| Direct reading of encrypted token columns | Confidentiality |
| Unauthorized ciphertext modification | Integrity verification |
| Authentication tag modification | Integrity verification |
| Decryption using an incorrect key | Authentication failure |

### 11.2 Limitations

Application-level encryption does not protect against every form of
compromise.

The current implementation does not protect against:

- A fully compromised backend with access to the encryption key.
- Unauthorized access to both the database and the encryption key.
- Plaintext credentials captured from application process memory.
- Credentials previously disclosed or copied before encryption.
- Unauthorized replacement of an encrypted value with another valid
  ciphertext produced under the same key.
- Replay of an older valid encrypted payload.

The current payload format does not bind encrypted credentials to
a particular subscription, user, service or token type through
additional authenticated data.

Consequently, AES-GCM integrity verification alone does not detect
the substitution of one valid encrypted credential for another.

The encryption mechanism also does not replace HTTPS, database access
control, provider authorization or application authentication.

### 11.3 Possible future improvements

The following improvements may be considered for future deployments:

- A dedicated key management service.
- Key identifiers in encrypted payloads.
- Support for multiple decryption keys during rotation.
- An automated and transactional key rotation utility.
- Additional authenticated data binding ciphertext to its subscription.
- Automated verification of encrypted backups and key compatibility.
- Non-sensitive monitoring of decryption failures.

These improvements are not part of the current implementation.

## 12. Consequences

The selected architecture introduces a dependency on the availability
of the encryption key.

| Benefit | Trade-off |
| ------- | --------- |
| Tokens are not directly readable in database dumps | The application must retain access to the correct key |
| Ciphertext integrity is verified | Corrupted credentials cannot be recovered |
| Encryption is centralized | Internal consumers must use the connection service |
| No additional cryptographic dependency | Key lifecycle management remains an operational responsibility |
| Independent runtime key provisioning | Deployment configurations must remain consistent |
| Existing database schema supports encrypted text | Encrypted payloads require more storage than plaintext tokens |

The key must therefore be managed as a critical application secret.

The loss of the database and the loss of the encryption key have
different recovery procedures, but both can affect the availability
of delegated service connections.

## 13. Summary

AREA uses AES-256-GCM to protect delegated OAuth access and refresh
tokens before PostgreSQL persistence.

Each encryption generates a fresh 96-bit initialization vector and
produces a 128-bit authentication tag.

The encryption key is supplied at runtime and remains outside the
source code, repository and database.

Credentials are decrypted only when required by authorized internal
operations.

Modified encrypted payloads are rejected rather than returned as
unauthenticated plaintext.

The implementation has been verified through cryptographic unit tests,
real PostgreSQL persistence tests, single-byte tampering tests and
database dump comparisons.

Key provisioning and rotation are documented to ensure that existing
credentials and database backups remain recoverable during controlled
maintenance.

The current implementation satisfies the SEC-CRYPTO requirements
without introducing additional cryptographic dependencies.
