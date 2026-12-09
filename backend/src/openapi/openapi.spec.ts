import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getQueueToken } from '@nestjs/bullmq';
import {
  Controller,
  Get,
  Global,
  INestApplication,
  Module,
  RequestMethod,
  Type,
} from '@nestjs/common';
import {
  GUARDS_METADATA,
  METHOD_METADATA,
  PATH_METADATA,
} from '@nestjs/common/constants';
import { ConfigModule } from '@nestjs/config';
import { ModulesContainer } from '@nestjs/core';
import {
  ApiBearerAuth,
  ApiExcludeEndpoint,
  OpenAPIObject,
} from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm';
import cookieParser from 'cookie-parser';
import supertest from 'supertest';
import { DataSource } from 'typeorm';

import { AppModule } from '../app.module';
import { EmailVerificationToken } from '../auth/entities/email-verification-token.entity';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RUNS_QUEUE } from '../queue/runs-queue';
import { User } from '../users/entities/user.entity';
import { OpenApiModule } from './openapi.module';
import { OpenApiService } from './openapi.service';

type HttpMethod =
  | 'get'
  | 'post'
  | 'put'
  | 'delete'
  | 'patch'
  | 'options'
  | 'head';

const HTTP_METHODS: Record<number, HttpMethod> = {
  [RequestMethod.GET]: 'get',
  [RequestMethod.POST]: 'post',
  [RequestMethod.PUT]: 'put',
  [RequestMethod.DELETE]: 'delete',
  [RequestMethod.PATCH]: 'patch',
  [RequestMethod.OPTIONS]: 'options',
  [RequestMethod.HEAD]: 'head',
};

function loadTestEnv(): void {
  const envExamplePath = path.resolve(process.cwd(), '.env.example');
  if (fs.existsSync(envExamplePath)) {
    for (const line of fs.readFileSync(envExamplePath, 'utf8').split('\n')) {
      const trimmed = line.trim();

      if (!trimmed || trimmed.startsWith('#'))
          continue;

      const eqIndex = trimmed.indexOf('=');

      if (eqIndex <= 0)
          continue;

      const key = trimmed.slice(0, eqIndex).trim();
      const val = trimmed.slice(eqIndex + 1).trim();
      if (val) {
        process.env[key] ||= val;
      }
    }
  }

  process.env.PORT ||= '3000';
  process.env.DB_HOST ||= 'localhost';
  process.env.DB_PORT ||= '5432';
  process.env.DB_USER ||= 'area';
  process.env.DB_PASSWORD ||= 'area_dev';
  process.env.DB_NAME ||= 'area';
  process.env.SMTP_HOST ||= 'localhost';
  process.env.SMTP_PORT ||= '1025';
  process.env.SMTP_FROM ||= 'noreply@area.local';
  process.env.API_URL ||= 'http://localhost:3000';
  process.env.FRONTEND_URL ||= 'http://localhost:5173';
  process.env.JWT_SECRET ||= randomBytes(32).toString('hex');
  process.env.OAUTH_TOKEN_ENCRYPTION_KEY = randomBytes(32).toString('hex');
}

function normalizePath(prefix?: string, routePath?: string): string {
  const cleanPrefix = String(prefix ?? '').replace(/^\/+|\/+$/g, '');
  const cleanRoute = String(routePath ?? '').replace(/^\/+|\/+$/g, '');
  const combined = [cleanPrefix, cleanRoute].filter(Boolean).join('/');
  return `/${combined}`.replace(/:([A-Za-z0-9_]+)/g, '{$1}');
}

function extractExpressRoutes(expressApp: any): string[] {
  const router = expressApp.router ?? expressApp._router;
  expect(router?.stack).toBeDefined();

  const discovered = new Set<string>();
  for (const layer of router.stack) {
    if (!layer.route)
        continue;
    const openApiPath = layer.route.path.replace(/:([A-Za-z0-9_]+)/g, '{$1}');

    if (openApiPath.startsWith('/api/docs'))
        continue;

    for (const [method, enabled] of Object.entries(layer.route.methods)) {
      if (!enabled || method === '_all')
          continue;
      discovered.add(`${method.toLowerCase()} ${openApiPath}`);
    }
  }
  return [...discovered].sort();
}

const HTTP_METHODS_AS_STRING = [
      'get',
      'post',
      'put',
      'delete',
      'patch',
      'options',
      'head',
]

function extractOpenApiOperations(doc: OpenAPIObject) {
  const operations: Array<
  {
    key: string;
    method: HttpMethod;
    path: string;
    spec: any;
  }
  > = [];

  for (const [pathKey, pathItem] of Object.entries(doc.paths ?? {})) {
    for (const method of HTTP_METHODS_AS_STRING as HttpMethod[]) {
      if (pathItem?.[method]) {
        operations.push({
          key: `${method} ${pathKey}`,
          method,
          path: pathKey,
          spec: pathItem[method],
        });
      }
    }
  }
  return operations;
}

function collectControllerRoutes(modulesContainer: ModulesContainer) {
  const routes = new Map<string, { hasJwtGuard: boolean }>();

  for (const moduleRef of modulesContainer.values()) {
    for (const controllerWrapper of moduleRef.controllers.values()) {
      const { metatype, instance } = controllerWrapper;
      if (!metatype || !instance)
          continue;

      const controllerPath = Reflect.getMetadata(PATH_METADATA, metatype) ?? '';
      const classGuards = Reflect.getMetadata(GUARDS_METADATA, metatype) ?? [];
      const proto = Object.getPrototypeOf(instance);

      for (const propName of Object.getOwnPropertyNames(proto)) {
        if (propName === 'constructor')
            continue;

        const handler = proto[propName];
        if (typeof handler !== 'function')
            continue;

        const methodEnum = Reflect.getMetadata(METHOD_METADATA, handler);
        if (methodEnum === undefined)
            continue;

        const routePath = Reflect.getMetadata(PATH_METADATA, handler) ?? '';
        const methodGuards = Reflect.getMetadata(GUARDS_METADATA, handler) ?? [];
        const httpMethod = HTTP_METHODS[methodEnum];
        if (!httpMethod)
            continue;

        const fullPath = normalizePath(controllerPath, routePath);
        const allGuards = [...classGuards, ...methodGuards];
        const hasJwtGuard = allGuards.some((g) => g === JwtAuthGuard || g?.name === 'JwtAuthGuard');

        routes.set(`${httpMethod} ${fullPath}`, { hasJwtGuard });
      }
    }
  }
  return routes;
}

async function verifyOpenApiContract(
  app: INestApplication,
  doc: OpenAPIObject,
  modulesContainer: ModulesContainer,
): Promise<void> {
  const expressRoutes = extractExpressRoutes(app.getHttpAdapter().getInstance());
  const openApiOps = extractOpenApiOperations(doc);
  const openApiRouteKeys = openApiOps.map((op) => op.key).sort();

  if (JSON.stringify(openApiRouteKeys) !== JSON.stringify(expressRoutes)) {
    throw new Error('Registered NestJS/Express routes and OpenAPI paths must match 1-to-1');
  }

  const controllerRoutes = collectControllerRoutes(modulesContainer);
  const request = supertest(app.getHttpServer());

  for (const op of openApiOps) {
    const meta = controllerRoutes.get(op.key);
    expect(meta).toBeDefined();

    const securityList = op.spec.security ?? [];
    const declaresBearer = securityList.some((sec: any) => 'bearer' in sec);

    if (declaresBearer !== meta!.hasJwtGuard) {
      throw new Error(`Security mismatch on "${op.key}": JwtAuthGuard=${meta!.hasJwtGuard} vs OpenAPI bearer=${declaresBearer}`);
    }

    if (meta!.hasJwtGuard) {
      expect(doc.components?.securitySchemes?.bearer).toBeDefined();
      const res = await request[op.method](op.path.replace(/\{[^}]+\}/g, 'test'));
      expect(res.status).toBe(401);
    }
  }

  for (const op of openApiOps) {
    const jsonSchema =
      op.spec.requestBody?.content?.['application/json']?.schema;
    if (!jsonSchema)
      continue;

    const resolvedSchema: any = jsonSchema.$ref
      ? doc.components?.schemas?.[
          jsonSchema.$ref.replace('#/components/schemas/', '')
        ]
      : jsonSchema;

    if (Object.keys(resolvedSchema?.properties ?? {}).length === 0) {
      throw new Error(
        `OpenAPI schema for "${op.key}" must expose DTO properties (got: ${JSON.stringify(resolvedSchema)})`,
      );
    }

    if (!controllerRoutes.get(op.key)?.hasJwtGuard) {
      const badRes = await request[op.method](op.path).send({
        __undeclared_openapi_field__: 'should-fail',
      });

      expect(badRes.status).toBe(400);
    }
  }
}

async function createTestApp(extraControllers: Type<unknown>[] = []) {
  loadTestEnv();

  const fakeRepository = {
    find: jest.fn().mockResolvedValue([]),
    findOne: jest.fn().mockResolvedValue(null),
    create: jest.fn((x: unknown) => x),
    save: jest.fn(async (x: unknown) => x),
    delete: jest.fn().mockResolvedValue({}),
    createQueryBuilder: () => ({
      setLock: () => ({ where: () => ({ getOne: async () => null }) }),
    }),
  };

  const fakeQueue = {
    add: jest.fn().mockResolvedValue(undefined),
    close: jest.fn().mockResolvedValue(undefined),
  };

  const fakeDataSource = {
    options: { type: 'postgres' },
    entityMetadatas: [],
    getRepository: () => fakeRepository,
    getTreeRepository: () => fakeRepository,
    transaction: async (cb: any) =>
      cb({
        getRepository: () => fakeRepository,
        update: async () => ({}),
      }),
  };

  const appImports: any[] = Reflect.getMetadata('imports', AppModule) ?? [];
  const nonDbImports = appImports.filter((mod) => {
    const modName = mod?.module?.name ?? mod?.name ?? '';
    return modName !== 'TypeOrmModule';
  });

  const dbProviders = [
    { provide: DataSource, useValue: fakeDataSource },
    { provide: getDataSourceToken(), useValue: fakeDataSource },
    { provide: getRepositoryToken(User), useValue: fakeRepository },
    {
      provide: getRepositoryToken(EmailVerificationToken),
      useValue: fakeRepository,
    },
  ];

  @Global()
  @Module({
    providers: dbProviders,
    exports: dbProviders.map((p) => p.provide),
  })
  class FakeDatabaseModule {}

  const moduleRef = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
      FakeDatabaseModule,
      OpenApiModule,
      ...nonDbImports,
    ],
    controllers: extraControllers,
  })
    .overrideProvider(DataSource)
    .useValue(fakeDataSource)
    .overrideProvider(getDataSourceToken())
    .useValue(fakeDataSource)
    .overrideProvider(getRepositoryToken(User))
    .useValue(fakeRepository)
    .overrideProvider(getRepositoryToken(EmailVerificationToken))
    .useValue(fakeRepository)
    .overrideProvider(getQueueToken(RUNS_QUEUE))
    .useValue(fakeQueue)
    .compile();

  const app = moduleRef.createNestApplication();
  app.use(cookieParser());

  const openApiService = moduleRef.get(OpenApiService);
  openApiService.configureGlobalValidation(app);
  const doc = openApiService.createDocument(app);

  await app.init();

  return { app, doc, modulesContainer: app.get(ModulesContainer) };
}

describe('OpenAPI Contract (OpenApiModule)', () => {
  it('correspond 1-pour-1 aux routes, guards et validations DTO enregistrés', async () => {
    const { app, doc, modulesContainer } = await createTestApp();

    try {
      await verifyOpenApiContract(app, doc, modulesContainer);

      expect(doc.paths['/health']?.get?.responses?.['200']).toBeDefined();
      const healthRes = await supertest(app.getHttpServer()).get('/health');
      expect(healthRes.status).toBe(200);
    } finally {
      await app.close();
    }
  });

  it('échoue si une route Express est exclue de la spec OpenAPI', async () => {
    @Controller('drift')
    class UndocumentedController {
      @Get('hidden')
      @ApiExcludeEndpoint()
      hidden() {
        return 'secret';
      }
    }

    const { app, doc, modulesContainer } = await createTestApp([
      UndocumentedController,
    ]);

    try {
      await expect(
        verifyOpenApiContract(app, doc, modulesContainer),
      ).rejects.toThrow(
        /Registered NestJS\/Express routes and OpenAPI paths must match 1-to-1/,
      );
    } finally {
      await app.close();
    }
  });

  it('échoue si OpenAPI déclare bearer sans JwtAuthGuard sur le controller', async () => {
    @Controller('drift')
    class GuardDriftController {
      @Get('unguarded')
      @ApiBearerAuth()
      openApiSaysBearerWithoutGuard() {
        return 'ok';
      }
    }

    const { app, doc, modulesContainer } = await createTestApp([
      GuardDriftController,
    ]);

    try {
      await expect(
        verifyOpenApiContract(app, doc, modulesContainer),
      ).rejects.toThrow(/Security mismatch on "get \/drift\/unguarded"/);
    } finally {
      await app.close();
    }
  });
});