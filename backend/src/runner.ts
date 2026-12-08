import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { RunnerModule } from './runner/runner.module';

/**
 * Runner's entry point
 */
async function bootstrap() {
  const app = await NestFactory.createApplicationContext(RunnerModule);
  // On SIGTERM, the run in progress finishes before the process exits.
  app.enableShutdownHooks();
  new Logger('Runner').log('Waiting for runs');
}

void bootstrap();
