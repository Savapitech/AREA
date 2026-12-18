import { join } from 'node:path';
import { DataSource } from 'typeorm';

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

async function run(): Promise<void> {
  const dataSource = new DataSource({
    type: 'postgres',
    host: requiredEnv('DB_HOST'),
    port: Number(requiredEnv('DB_PORT')),
    username: requiredEnv('DB_USER'),
    password: requiredEnv('DB_PASSWORD'),
    database: requiredEnv('DB_NAME'),
    connectTimeoutMS: 10_000,
    entities: [join(__dirname, '../**/*.entity.js')],
    migrations: [join(__dirname, 'migrations/*.js')],
    synchronize: false,
  });

  await dataSource.initialize();
  try {
    const applied = await dataSource.runMigrations();
    console.log(
      `Migrations complete: ${applied.length} applied (${applied.map((m) => m.name).join(', ') || 'none'}).`,
    );
  } finally {
    await dataSource.destroy();
  }
}

void run().catch((error: unknown) => {
  console.error('Migration job failed:', error);
  process.exit(1);
});
