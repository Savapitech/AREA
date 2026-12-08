import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Adds unique node names used by workflow key paths.
 */
export class AddWorkflowNodeName1796770000000 implements MigrationInterface {
  name = 'AddWorkflowNodeName1796770000000';

  /**
   * Adds node names and assigns names to existing nodes.
   */
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "nodes"
      ADD COLUMN "name" character varying(100)
    `);

    await queryRunner.query(`
      WITH numbered_nodes AS (
        SELECT
          id,
          ROW_NUMBER() OVER (
            PARTITION BY workflow_id
            ORDER BY position, id
          ) AS node_number
        FROM nodes
      )
      UPDATE nodes
      SET name = 'node_' || numbered_nodes.node_number
      FROM numbered_nodes
      WHERE nodes.id = numbered_nodes.id
    `);

    await queryRunner.query(`
      ALTER TABLE "nodes"
      ALTER COLUMN "name" SET NOT NULL
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_nodes_workflow_name"
      ON "nodes" ("workflow_id", "name")
    `);
  }

  /**
   * Removes node names and their uniqueness constraint.
   */
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX "UQ_nodes_workflow_name"
    `);

    await queryRunner.query(`
      ALTER TABLE "nodes"
      DROP COLUMN "name"
    `);
  }
}
