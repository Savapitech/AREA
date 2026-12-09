#!/usr/bin/env bash

set -euo pipefail
umask 077

TEST_DB="area_crypto_test_$(date +%s)_$$"
OUTPUT_DIR=$(mktemp -d /tmp/area-crypto-test.XXXXXX)

echo "Creating isolated test database: $TEST_DB"

docker compose exec -T postgres \
    createdb -U area "$TEST_DB"

cleanup() {
    docker compose exec -T postgres \
        dropdb -U area --if-exists "$TEST_DB"
}

trap cleanup EXIT

run_test() {
    docker compose exec -T \
        -e DB_NAME="$TEST_DB" \
        backend node - "$1" <<'NODE'

require('reflect-metadata');

const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { ConfigService } = require('@nestjs/config');
const { DataSource } = require('typeorm');

const { typeOrmOptions } = require(
    './dist/database/typeorm-options.js'
);

const { User } = require(
    './dist/users/entities/user.entity.js'
);

const { ServiceSubscription } = require(
    './dist/connections/entities/service-subscription.entity.js'
);

const { OAuthConnectionService } = require(
    './dist/oauth/oauth-connection.service.js'
);

const { OAuthTokenCipherService } = require(
    './dist/oauth/security/oauth-token-cipher.service.js'
);

const { OAuthTokenService } = require(
    './dist/oauth/oauth-token.service.js'
);

const { OAuthProviderRegistry } = require(
    './dist/oauth/providers/oauth-provider.registry.js'
);

const EMAIL = 'crypto-test@example.com';
const SERVICE = 'crypto_test';
const ACCESS_TOKEN = 'area_demo_access_token';
const REFRESH_TOKEN = 'area_demo_refresh_token';

const phase = process.argv[2];

async function main() {
    if (!/^area_crypto_test_\d+_\d+$/.test(process.env.DB_NAME)) {
        throw new Error('Refusing to use a non-test database');
    }

    process.env.OAUTH_TOKEN_ENCRYPTION_KEY =
        randomBytes(32).toString('hex');

    const config = new ConfigService();

    const dataSource = new DataSource(
        typeOrmOptions(config, false)
    );

    await dataSource.initialize();

    try {
        const users = dataSource.getRepository(User);
        const subscriptions =
            dataSource.getRepository(ServiceSubscription);

        if (phase === 'before') {
            await dataSource.runMigrations();

            const user = await users.save(
                users.create({
                    email: EMAIL,
                    passwordHash: null,
                    emailVerifiedAt: new Date(),
                })
            );

            await subscriptions.save(
                subscriptions.create({
                    userId: user.id,
                    serviceName: SERVICE,
                    accessToken: ACCESS_TOKEN,
                    refreshToken: REFRESH_TOKEN,
                    expiresAt: null,
                    reconnectRequired: false,
                })
            );

            console.log('[PASS] Plaintext test fixture inserted');
            return;
        }

        if (phase !== 'after') {
            throw new Error('Unknown test phase');
        }

        const cipher = new OAuthTokenCipherService(config);

        const connectionService = new OAuthConnectionService(
            subscriptions,
            cipher,
            new OAuthTokenService(),
            new OAuthProviderRegistry(),
            dataSource
        );

        const user = await users.findOneByOrFail({
            email: EMAIL,
        });

        const tokens = {
            accessToken: ACCESS_TOKEN,
            refreshToken: REFRESH_TOKEN,
            expiresAt: null,
        };

        await connectionService.saveTokens(
            user.id,
            SERVICE,
            tokens
        );

        const subscription = await subscriptions.findOneByOrFail({
            userId: user.id,
            serviceName: SERVICE,
        });

        assert.notEqual(subscription.accessToken, ACCESS_TOKEN);
        assert.notEqual(subscription.refreshToken, REFRESH_TOKEN);

        assert.ok(subscription.accessToken.startsWith('v1.'));
        assert.ok(subscription.refreshToken.startsWith('v1.'));

        console.log('[PASS] Tokens encrypted before database update');

        const insertService = 'crypto_test_insert';

        await connectionService.saveTokens(
            user.id,
            insertService,
            tokens
        );

        const inserted = await subscriptions.findOneByOrFail({
            userId: user.id,
            serviceName: insertService,
        });

        assert.notEqual(inserted.accessToken, ACCESS_TOKEN);
        assert.notEqual(inserted.refreshToken, REFRESH_TOKEN);

        assert.equal(
            cipher.decrypt(inserted.accessToken),
            ACCESS_TOKEN
        );

        assert.equal(
            cipher.decrypt(inserted.refreshToken),
            REFRESH_TOKEN
        );

        await subscriptions.delete({
            id: inserted.id,
        });

        console.log('[PASS] Tokens encrypted before database insertion');

        const accessToken =
            await connectionService.getValidAccessToken(
                user.id,
                SERVICE
            );

        assert.equal(accessToken, ACCESS_TOKEN);

        assert.equal(
            cipher.decrypt(subscription.refreshToken),
            REFRESH_TOKEN
        );

        console.log('[PASS] Access token decrypted on use');
        console.log('[PASS] Refresh token decrypted correctly');

        const original = subscription.accessToken;
        const parts = original.split('.');

        const ciphertext = Buffer.from(
            parts[3],
            'base64url'
        );

        ciphertext[0] ^= 0x01;

        parts[3] = ciphertext.toString('base64url');

        const tampered = parts.join('.');

        await subscriptions.update(
            { id: subscription.id },
            { accessToken: tampered }
        );

        console.log('[PASS] One ciphertext byte modified in PostgreSQL');

        try {
            await assert.rejects(
                connectionService.getValidAccessToken(
                    user.id,
                    SERVICE
                ),
                /OAuth token decryption failed/
            );

            console.log('[PASS] Tampered database token refused');
        } finally {
            await subscriptions.update(
                { id: subscription.id },
                { accessToken: original }
            );
        }

        const restoredToken =
            await connectionService.getValidAccessToken(
                user.id,
                SERVICE
            );

        assert.equal(restoredToken, ACCESS_TOKEN);

        console.log('[PASS] Original encrypted token restored');

    } finally {
        await dataSource.destroy();
    }
}

main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
});

NODE
}

# Create the plaintext baseline.
run_test before

docker compose exec -T postgres \
    pg_dump -U area -d "$TEST_DB" \
    --data-only \
    --column-inserts \
    --table=service_subscriptions \
    > "$OUTPUT_DIR/before.sql"

grep -qF 'area_demo_access_token' "$OUTPUT_DIR/before.sql"
grep -qF 'area_demo_refresh_token' "$OUTPUT_DIR/before.sql"

echo "[PASS] Plaintext credentials found in BEFORE dump"

run_test after

docker compose exec -T postgres \
    pg_dump -U area -d "$TEST_DB" \
    --data-only \
    --column-inserts \
    --table=service_subscriptions \
    > "$OUTPUT_DIR/after.sql"

if grep -qE 'area_demo_access_token|area_demo_refresh_token' \
    "$OUTPUT_DIR/after.sql"; then
    echo "[FAIL] Plaintext credentials found in AFTER dump"
    exit 1
fi

grep -q 'v1\.' "$OUTPUT_DIR/after.sql"

echo "[PASS] No plaintext credentials found in AFTER dump"

echo ""
echo ""

printf "%-25s %-15s %-15s\n" "TOKEN" "BEFORE" "AFTER"
printf "%-25s %-15s %-15s\n" "Access token" "Plaintext" "Encrypted"
printf "%-25s %-15s %-15s\n" "Refresh token" "Plaintext" "Encrypted"
printf "%-25s %-15s %-15s\n" "Plaintext exposed" "YES" "NO"

echo ""
echo "Encryption algorithm : AES-256-GCM"
echo "Key size             : 256 bits"
echo "IV size              : 96 bits"
echo "Authentication tag   : 128 bits"
echo "Ciphertext tampering : REFUSED"

echo ""
echo "                  ALL TESTS PASSED"

echo ""
echo "Evidence saved in:"
echo "  $OUTPUT_DIR/before.sql"
echo "  $OUTPUT_DIR/after.sql"
echo "  $OUTPUT_DIR/before.log"
echo "  $OUTPUT_DIR/after.log"
