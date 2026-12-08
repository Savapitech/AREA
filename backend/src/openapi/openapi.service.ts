import { INestApplication, Injectable, ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, OpenAPIObject, SwaggerModule } from '@nestjs/swagger';

@Injectable()
export class OpenApiService {
  configureGlobalValidation(app: INestApplication): void {
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
  }

  createDocument(app: INestApplication): OpenAPIObject {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('AREA API')
      .setDescription('AREA Backend API documentation')
      .setVersion('1.0')
      .addBearerAuth()
      .build();

    return SwaggerModule.createDocument(app, swaggerConfig);
  }

  setup(app: INestApplication, path = 'api/docs'): void {
    const doc = this.createDocument(app);
    SwaggerModule.setup(path, app, doc);
  }
}
