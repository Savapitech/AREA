import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPollingStates1796780000000 implements MigrationInterface {
  name = 'AddPollingStates1796780000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "polling_states" (
        "node_id" uuid NOT NULL,
        "seen_event_ids" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "last_polled_at" TIMESTAMP WITH TIME ZONE NOT NULL,
        CONSTRAINT "PK_polling_states_node_id" PRIMARY KEY ("node_id"),
        CONSTRAINT "FK_polling_states_node_id"
          FOREIGN KEY ("node_id")
          REFERENCES "nodes"("id")
          ON DELETE CASCADE
          ON UPDATE NO ACTION
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE "polling_states"
    `);
  }
}
