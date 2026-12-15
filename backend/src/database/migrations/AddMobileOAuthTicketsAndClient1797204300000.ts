import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Adds the originating client surface to pending OAuth states and creates
 * the single-use start tickets table for mobile system-browser OAuth flows.
 */
export class AddMobileOAuthTicketsAndClient1797204300000 implements MigrationInterface {
  name = 'AddMobileOAuthTicketsAndClient1797204300000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "oauth_states"
      ADD COLUMN "client" character varying(16) NOT NULL DEFAULT 'web'
    `);
    await queryRunner.query(`
      CREATE TABLE "oauth_tickets" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "user_id" uuid NOT NULL,
        "service_name" character varying(100) NOT NULL,
        "ticket_hash" character varying(64) NOT NULL,
        "expires_at" TIMESTAMP WITH TIME ZONE NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
        CONSTRAINT "PK_oauth_tickets_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_oauth_tickets_user_id" FOREIGN KEY ("user_id")
          REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION
      )
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_oauth_tickets_user_id" ON "oauth_tickets" ("user_id")
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "IDX_oauth_tickets_ticket_hash" ON "oauth_tickets" ("ticket_hash")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_oauth_tickets_ticket_hash"`,
    );
    await queryRunner.query(`DROP INDEX "public"."IDX_oauth_tickets_user_id"`);
    await queryRunner.query(`DROP TABLE "oauth_tickets"`);
    await queryRunner.query(`
      ALTER TABLE "oauth_states"
      DROP COLUMN "client"
    `);
  }
}
