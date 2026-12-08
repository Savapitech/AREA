import { MigrationInterface, QueryRunner } from 'typeorm';

export class SchemaUpdate1796123012194 implements MigrationInterface {
  name = 'SchemaUpdate1796123012194';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "runs" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "workflow_id" uuid NOT NULL, "status" character varying(50) NOT NULL DEFAULT 'pending', "started_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "finished_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_46d6a1e257c38ba58f1a3c30836" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_eb87ec7998d1c9fbe0d0a2b84e" ON "runs"  ("workflow_id") `,
    );
    await queryRunner.query(
      `CREATE TABLE "node_results" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "run_id" uuid NOT NULL, "node_id" uuid NOT NULL, "status" character varying(50) NOT NULL DEFAULT 'pending', "output" jsonb, "error" text, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_eb4c226d2e8cc12bc5bcc4e1150" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_fb8c0596043b609bfa9f977325" ON "node_results"  ("run_id", "node_id") `,
    );
    await queryRunner.query(
      `CREATE TABLE "nodes" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "workflow_id" uuid NOT NULL, "type" character varying(50) NOT NULL, "service" character varying(100) NOT NULL, "operation" character varying(100) NOT NULL, "config" jsonb NOT NULL DEFAULT '{}'::jsonb, "position" integer NOT NULL DEFAULT '0', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_682d6427523a0fa43d062ea03ee" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_e787f08bd0e38aa2d4ad40ce95" ON "nodes"  ("workflow_id") `,
    );
    await queryRunner.query(
      `CREATE TABLE "workflows" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "user_id" uuid NOT NULL, "name" character varying(255) NOT NULL, "enabled" boolean NOT NULL DEFAULT false, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_5b5757cc1cd86268019fef52e0c" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "edges" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "workflow_id" uuid NOT NULL, "source_node_id" uuid NOT NULL, "target_node_id" uuid NOT NULL, CONSTRAINT "PK_46bb3dd9779f5e6d0d2200cc1b0" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_99806df907a7665d82efe26c01" ON "edges"  ("source_node_id", "target_node_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_4d8ada08e5ff881a9234c1569e" ON "edges"  ("workflow_id") `,
    );
    await queryRunner.query(
      `ALTER TABLE "runs" ADD CONSTRAINT "FK_eb87ec7998d1c9fbe0d0a2b84ed" FOREIGN KEY ("workflow_id") REFERENCES "workflows"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "node_results" ADD CONSTRAINT "FK_33608959c33f63b5751a9ddbc2e" FOREIGN KEY ("run_id") REFERENCES "runs"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "node_results" ADD CONSTRAINT "FK_44035f0890af77124f100717713" FOREIGN KEY ("node_id") REFERENCES "nodes"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "nodes" ADD CONSTRAINT "FK_e787f08bd0e38aa2d4ad40ce951" FOREIGN KEY ("workflow_id") REFERENCES "workflows"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "workflows" ADD CONSTRAINT "FK_0a52180b1fead686fa874dcf951" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "edges" ADD CONSTRAINT "FK_4d8ada08e5ff881a9234c1569e5" FOREIGN KEY ("workflow_id") REFERENCES "workflows"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "edges" ADD CONSTRAINT "FK_eb707f827b6fe1d48be617fc17c" FOREIGN KEY ("source_node_id") REFERENCES "nodes"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "edges" ADD CONSTRAINT "FK_4ef9a64dd46e7179c6a5744c3d4" FOREIGN KEY ("target_node_id") REFERENCES "nodes"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "edges" DROP CONSTRAINT "FK_4ef9a64dd46e7179c6a5744c3d4"`,
    );
    await queryRunner.query(
      `ALTER TABLE "edges" DROP CONSTRAINT "FK_eb707f827b6fe1d48be617fc17c"`,
    );
    await queryRunner.query(
      `ALTER TABLE "edges" DROP CONSTRAINT "FK_4d8ada08e5ff881a9234c1569e5"`,
    );
    await queryRunner.query(
      `ALTER TABLE "workflows" DROP CONSTRAINT "FK_0a52180b1fead686fa874dcf951"`,
    );
    await queryRunner.query(
      `ALTER TABLE "nodes" DROP CONSTRAINT "FK_e787f08bd0e38aa2d4ad40ce951"`,
    );
    await queryRunner.query(
      `ALTER TABLE "node_results" DROP CONSTRAINT "FK_44035f0890af77124f100717713"`,
    );
    await queryRunner.query(
      `ALTER TABLE "node_results" DROP CONSTRAINT "FK_33608959c33f63b5751a9ddbc2e"`,
    );
    await queryRunner.query(
      `ALTER TABLE "runs" DROP CONSTRAINT "FK_eb87ec7998d1c9fbe0d0a2b84ed"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_4d8ada08e5ff881a9234c1569e"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_99806df907a7665d82efe26c01"`,
    );
    await queryRunner.query(`DROP TABLE "edges"`);
    await queryRunner.query(`DROP TABLE "workflows"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_e787f08bd0e38aa2d4ad40ce95"`,
    );
    await queryRunner.query(`DROP TABLE "nodes"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_fb8c0596043b609bfa9f977325"`,
    );
    await queryRunner.query(`DROP TABLE "node_results"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_eb87ec7998d1c9fbe0d0a2b84e"`,
    );
    await queryRunner.query(`DROP TABLE "runs"`);
  }
}
