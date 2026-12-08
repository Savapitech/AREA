import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module';
import { OpenApiService } from './openapi/openapi.service';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.use(cookieParser());

  const openApiService = app.get(OpenApiService);
  openApiService.configureGlobalValidation(app);
  openApiService.setup(app, 'api/docs');

  const config = app.get(ConfigService);
  await app.listen(Number(config.getOrThrow<string>('PORT')));
}

void bootstrap();