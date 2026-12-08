import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Adds labeled condition branches to workflow edges.
 */
export class AddWorkflowEdgeBranch1796760000000 implements MigrationInterface {
  name = 'AddWorkflowEdgeBranch1796760000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "edges"
      ADD COLUMN "branch" character varying(5)
    `);

    await queryRunner.query(`
      ALTER TABLE "edges"
      ADD CONSTRAINT "CHK_edges_branch"
      CHECK ("branch" IN ('true', 'false') OR "branch" IS NULL)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "edges"
      DROP CONSTRAINT "CHK_edges_branch"
    `);

    await queryRunner.query(`
      ALTER TABLE "edges"
      DROP COLUMN "branch"
    `);
  }
}
