import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * A finished run and the results of its nodes can no longer be changed or
 * deleted: PostgreSQL refuses it, whoever sends the query. Deleting a workflow
 * or an account still deletes its runs, through the foreign keys: a query sent
 * by hand fires the triggers at depth 1, a foreign key at a deeper level.
 */
export class AddImmutableRuns1797500000000 implements MigrationInterface {
  name = 'AddImmutableRuns1797500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE FUNCTION "protect_finished_runs"() RETURNS trigger
      LANGUAGE plpgsql AS $$
      DECLARE
        target uuid;
        run_status text;
      BEGIN
        IF TG_OP = 'DELETE' AND pg_trigger_depth() > 1 THEN
          RETURN OLD;
        END IF;

        IF TG_TABLE_NAME = 'runs' THEN
          target := OLD.id;
        ELSE
          target := OLD.run_id;
        END IF;

        SELECT status INTO run_status FROM "runs" WHERE id = target;

        IF run_status IN ('succeeded', 'failed') THEN
          RAISE EXCEPTION 'run % is finished: it cannot be changed or deleted', target
            USING ERRCODE = 'restrict_violation';
        END IF;

        RETURN CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
      END
      $$
    `);
    await queryRunner.query(`
      CREATE TRIGGER "protect_runs" BEFORE UPDATE OR DELETE ON "runs"
      FOR EACH ROW EXECUTE FUNCTION "protect_finished_runs"()
    `);
    await queryRunner.query(`
      CREATE TRIGGER "protect_node_results" BEFORE UPDATE OR DELETE ON "node_results"
      FOR EACH ROW EXECUTE FUNCTION "protect_finished_runs"()
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TRIGGER "protect_node_results" ON "node_results"`,
    );
    await queryRunner.query(`DROP TRIGGER "protect_runs" ON "runs"`);
    await queryRunner.query(`DROP FUNCTION "protect_finished_runs"()`);
  }
}
