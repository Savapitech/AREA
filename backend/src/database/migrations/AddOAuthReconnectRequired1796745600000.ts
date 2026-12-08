import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddOAuthReconnectRequired1796745600000
  implements MigrationInterface
{
  name = 'AddOAuthReconnectRequired1796745600000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "service_subscriptions"
      ADD COLUMN "reconnect_required"
      boolean NOT NULL DEFAULT false
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "service_subscriptions"
      DROP COLUMN "reconnect_required"
    `);
  }
}
