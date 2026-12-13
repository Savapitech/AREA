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
      .setDescription(
        'Connect services together: when an Action happens, run REActions.\n\n' +
          'Routes with a padlock need an access token. Get one from ' +
          '`POST /auth/login`, then paste it in **Authorize**.',
      )
      .setVersion('1.0')
      .addBearerAuth({
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Access token returned by `POST /auth/login`.',
      })
      .addTag('Auth', 'Accounts, email verification and access tokens')
      .addTag('OAuth', 'Connections between a user and third-party services')
      .addTag('Workflows', 'Graphs linking an Action to its REActions')
      .addTag('Runs', 'What each run of a workflow did')
      .addTag('Catalogue', 'Services and operations usable in workflows')
      .addTag('Health', 'Server status')
      .build();

    return SwaggerModule.createDocument(app, swaggerConfig);
  }

  setup(app: INestApplication, path = 'api/docs'): void {
    const doc = this.createDocument(app);
    SwaggerModule.setup(path, app, doc);
  }
}
