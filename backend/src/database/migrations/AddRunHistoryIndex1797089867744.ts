import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Lists the runs of a workflow newest first without sorting them: the index on
 * the workflow alone is replaced by one that also holds the order.
 */
export class AddRunHistoryIndex1797089867744 implements MigrationInterface {
  name = 'AddRunHistoryIndex1797089867744';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_eb87ec7998d1c9fbe0d0a2b84e"`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_42f8528a08972accefa7c1d6c6" ON "runs" ("workflow_id", "created_at", "id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_42f8528a08972accefa7c1d6c6"`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_eb87ec7998d1c9fbe0d0a2b84e" ON "runs" ("workflow_id")`,
    );
  }
}
