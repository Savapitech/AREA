import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Records the input and the timing of each node of a run, and allows one
 * result per node and run.
 */
export class AddNodeResultInputAndTiming1797016603836 implements MigrationInterface {
  name = 'AddNodeResultInputAndTiming1797016603836';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "node_results" ADD "input" jsonb`);
    await queryRunner.query(
      `ALTER TABLE "node_results" ADD "started_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()`,
    );
    await queryRunner.query(
      `ALTER TABLE "node_results" ADD "finished_at" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(
      `ALTER TABLE "node_results" ALTER COLUMN "status" SET DEFAULT 'running'`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_fb8c0596043b609bfa9f977325"`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_fb8c0596043b609bfa9f977325" ON "node_results" ("run_id", "node_id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_fb8c0596043b609bfa9f977325"`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_fb8c0596043b609bfa9f977325" ON "node_results" ("run_id", "node_id")`,
    );
    await queryRunner.query(
      `ALTER TABLE "node_results" ALTER COLUMN "status" SET DEFAULT 'pending'`,
    );
    await queryRunner.query(
      `ALTER TABLE "node_results" DROP COLUMN "finished_at"`,
    );
    await queryRunner.query(
      `ALTER TABLE "node_results" DROP COLUMN "started_at"`,
    );
    await queryRunner.query(`ALTER TABLE "node_results" DROP COLUMN "input"`);
  }
}
