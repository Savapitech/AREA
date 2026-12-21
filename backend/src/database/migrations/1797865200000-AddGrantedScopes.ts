import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddGrantedScopes1797865200000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "service_subscriptions"
      ADD COLUMN "granted_scopes" text[]
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "service_subscriptions"
      DROP COLUMN "granted_scopes"
    `);
  }
}
