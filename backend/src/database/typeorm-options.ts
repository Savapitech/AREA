import { join } from 'node:path';
import { ConfigService } from '@nestjs/config';
import type { TypeOrmModuleOptions } from '@nestjs/typeorm';

/**
 * Connection to PostgreSQL, shared by the server and the runners. Only the
 * server runs the pending migrations when it starts: several runners starting
 * at once would run them concurrently, and TypeORM takes no lock for that.
 */
export function typeOrmOptions(
  config: ConfigService,
  runMigrations: boolean,
): TypeOrmModuleOptions {
  return {
    type: 'postgres',
    host: config.getOrThrow<string>('DB_HOST'),
    port: Number(config.getOrThrow<string>('DB_PORT')),
    username: config.getOrThrow<string>('DB_USER'),
    password: config.getOrThrow<string>('DB_PASSWORD'),
    database: config.getOrThrow<string>('DB_NAME'),
    connectTimeoutMS: 10_000,
    // Every entity, as a runner declares only a few of them and TypeORM needs
    // all the entities their relations lead to.
    entities: [join(__dirname, '../**/*.entity.js')],
    autoLoadEntities: true,
    synchronize: false,
    migrations: [join(__dirname, 'migrations/*.js')],
    migrationsRun: runMigrations,
  };
}
