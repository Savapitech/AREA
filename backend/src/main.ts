import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import cookieParser from 'cookie-parser';
import { SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { configureGlobalValidation, createOpenApiDocument } from './openapi';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.use(cookieParser());
  configureGlobalValidation(app);
  const config = app.get(ConfigService);
  const doc = createOpenApiDocument(app);
  SwaggerModule.setup('api/docs', app, doc);

  await app.listen(Number(config.getOrThrow<string>('PORT')));
}

void bootstrap();