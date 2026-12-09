import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Runs are queued by the API and started later by a runner: created_at is when
 * the run was recorded, started_at when a runner took it. event holds what the
 * Action detected.
 */
export class SchemaUpdate1796673891867 implements MigrationInterface {
  name = 'SchemaUpdate1796673891867';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "runs" ADD "event" jsonb NOT NULL DEFAULT '{}'::jsonb`,
    );
    await queryRunner.query(
      `ALTER TABLE "runs" ADD "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()`,
    );
    await queryRunner.query(`UPDATE "runs" SET "created_at" = "started_at"`);
    await queryRunner.query(
      `ALTER TABLE "runs" ALTER COLUMN "status" SET DEFAULT 'queued'`,
    );
    await queryRunner.query(
      `UPDATE "runs" SET "status" = 'queued' WHERE "status" = 'pending'`,
    );
    await queryRunner.query(
      `ALTER TABLE "runs" ALTER COLUMN "started_at" DROP NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "runs" ALTER COLUMN "started_at" DROP DEFAULT`,
    );
    await queryRunner.query(
      `UPDATE "runs" SET "started_at" = NULL WHERE "status" = 'queued'`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_47c664242658f711316eedd34e" ON "runs" ("status", "created_at")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_47c664242658f711316eedd34e"`,
    );
    await queryRunner.query(
      `UPDATE "runs" SET "started_at" = "created_at" WHERE "started_at" IS NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "runs" ALTER COLUMN "started_at" SET DEFAULT now()`,
    );
    await queryRunner.query(
      `ALTER TABLE "runs" ALTER COLUMN "started_at" SET NOT NULL`,
    );
    await queryRunner.query(
      `UPDATE "runs" SET "status" = 'pending' WHERE "status" = 'queued'`,
    );
    await queryRunner.query(
      `ALTER TABLE "runs" ALTER COLUMN "status" SET DEFAULT 'pending'`,
    );
    await queryRunner.query(`ALTER TABLE "runs" DROP COLUMN "created_at"`);
    await queryRunner.query(`ALTER TABLE "runs" DROP COLUMN "event"`);
  }
}
