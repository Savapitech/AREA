import { MigrationInterface, QueryRunner } from 'typeorm';

export class SchemaUpdate1796645702078 implements MigrationInterface {
  name = 'SchemaUpdate1796645702078';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "oauth_states" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "user_id" uuid NOT NULL, "service_name" character varying(100) NOT NULL, "state_hash" character varying(64) NOT NULL, "code_verifier" text, "expires_at" TIMESTAMP WITH TIME ZONE NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "PK_c9df6e4203e8ca042bfe5bd00ec" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_73e9bb2ca346c18abb52343c45" ON "oauth_states"  ("user_id") `,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_5defe4681c33ccfc0f935f5139" ON "oauth_states"  ("state_hash") `,
    );
    await queryRunner.query(
      `ALTER TABLE "oauth_states" ADD CONSTRAINT "FK_73e9bb2ca346c18abb52343c456" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "oauth_states" DROP CONSTRAINT "FK_73e9bb2ca346c18abb52343c456"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_5defe4681c33ccfc0f935f5139"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_73e9bb2ca346c18abb52343c45"`,
    );
    await queryRunner.query(`DROP TABLE "oauth_states"`);
  }
}
