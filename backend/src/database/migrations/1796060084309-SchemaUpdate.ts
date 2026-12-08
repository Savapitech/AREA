import { MigrationInterface, QueryRunner } from 'typeorm';

export class SchemaUpdate1796060084309 implements MigrationInterface {
  name = 'SchemaUpdate1796060084309';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "service_subscriptions" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "user_id" uuid NOT NULL, "service_name" character varying(100) NOT NULL, "access_token" text, "refresh_token" text, "expires_at" TIMESTAMP WITH TIME ZONE, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_a85f7714ffe6a7c26e004a0f06d" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_a8ec2b203e9946dd547fd78327" ON "service_subscriptions"  ("user_id", "service_name") `,
    );
    await queryRunner.query(
      `ALTER TABLE "service_subscriptions" ADD CONSTRAINT "FK_d09577c1988644b831efacdef95" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "service_subscriptions" DROP CONSTRAINT "FK_d09577c1988644b831efacdef95"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_a8ec2b203e9946dd547fd78327"`,
    );
    await queryRunner.query(`DROP TABLE "service_subscriptions"`);
  }
}
