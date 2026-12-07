import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Adds a default creation timestamp to pending OAuth states.
 */
export class FixOAuthStateCreatedAt1796646000000
  implements MigrationInterface
{
  name = 'FixOAuthStateCreatedAt1796646000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "oauth_states"
      ALTER COLUMN "created_at"
      SET DEFAULT NOW()
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "oauth_states"
      ALTER COLUMN "created_at"
      DROP DEFAULT
    `);
  }
}
