
import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddBetterAuthTables1797330000000
  implements MigrationInterface
{
  name = 'AddBetterAuthTables1797330000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "ba_users" (
        "id" text PRIMARY KEY,
        "name" text NOT NULL,
        "email" text NOT NULL UNIQUE,
        "emailVerified" boolean NOT NULL DEFAULT false,
        "image" text,
        "createdAt" timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "ba_sessions" (
        "id" text PRIMARY KEY,
        "expiresAt" timestamptz NOT NULL,
        "token" text NOT NULL UNIQUE,
        "createdAt" timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" timestamptz NOT NULL,
        "ipAddress" text,
        "userAgent" text,
        "userId" text NOT NULL
          REFERENCES "ba_users" ("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "ba_accounts" (
        "id" text PRIMARY KEY,
        "accountId" text NOT NULL,
        "providerId" text NOT NULL,
        "userId" text NOT NULL
          REFERENCES "ba_users" ("id") ON DELETE CASCADE,
        "accessToken" text,
        "refreshToken" text,
        "idToken" text,
        "accessTokenExpiresAt" timestamptz,
        "refreshTokenExpiresAt" timestamptz,
        "scope" text,
        "password" text,
        "createdAt" timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" timestamptz NOT NULL
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "ba_verifications" (
        "id" text PRIMARY KEY,
        "identifier" text NOT NULL,
        "value" text NOT NULL,
        "expiresAt" timestamptz NOT NULL,
        "createdAt" timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "ba_sessions_userId_idx"
      ON "ba_sessions" ("userId")
    `);
    await queryRunner.query(`
      CREATE INDEX "ba_sessions_expiresAt_idx"
      ON "ba_sessions" ("expiresAt")
    `);
    await queryRunner.query(`
      CREATE INDEX "ba_accounts_userId_idx"
      ON "ba_accounts" ("userId")
    `);
    await queryRunner.query(`
      CREATE INDEX "ba_verifications_identifier_idx"
      ON "ba_verifications" ("identifier")
    `);
    await queryRunner.query(`
      CREATE INDEX "ba_verifications_expiresAt_idx"
      ON "ba_verifications" ("expiresAt")
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "ba_verifications"');
    await queryRunner.query('DROP TABLE "ba_accounts"');
    await queryRunner.query('DROP TABLE "ba_sessions"');
    await queryRunner.query('DROP TABLE "ba_users"');
  }
}
