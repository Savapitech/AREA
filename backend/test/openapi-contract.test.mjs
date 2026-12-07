import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { ModulesContainer } from '@nestjs/core';
import {
  PATH_METADATA,
  METHOD_METADATA,
  GUARDS_METADATA,
} from '@nestjs/common/constants.js';
import {
  Controller,
  Get,
  Global,
  Module,
  RequestMethod,
} from '@nestjs/common';
import { ApiBearerAuth, ApiExcludeEndpoint } from '@nestjs/swagger';
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import supertest from 'supertest';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const envExamplePath = path.resolve(__dirname, '../.env.example');
if (fs.existsSync(envExamplePath)) {
  for (const line of fs.readFileSync(envExamplePath, 'utf8').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    const val = trimmed.slice(eqIndex + 1).trim();
    process.env[key] ??= val;
  }
}

process.env.PORT ??= '3000';
process.env.DB_HOST ??= 'localhost';
process.env.DB_PORT ??= '5432';
process.env.DB_USER ??= 'area';
process.env.DB_PASSWORD ??= 'area_dev';
process.env.DB_NAME ??= 'area';
process.env.SMTP_HOST ??= 'localhost';
process.env.SMTP_PORT ??= '1025';
process.env.SMTP_FROM ??= 'noreply@area.local';
process.env.API_URL ??= 'http://localhost:3000';
process.env.FRONTEND_URL ??= 'http://localhost:5173';
process.env.JWT_SECRET ??= 'a'.repeat(64);
process.env.OAUTH_TOKEN_ENCRYPTION_KEY ??= 'a'.repeat(64);

const { ConfigModule } = await import('@nestjs/config');
const { User } = await import('../dist/users/entities/user.entity.js');
const { EmailVerificationToken } = await import(
  '../dist/auth/entities/email-verification-token.entity.js'
);
const { JwtAuthGuard } = await import('../dist/auth/guards/jwt-auth.guard.js');
const { configureGlobalValidation, createOpenApiDocument } = await import(
  '../dist/openapi.js'
);

const HTTP_METHODS = {
  [RequestMethod.GET]: 'get',
  [RequestMethod.POST]: 'post',
  [RequestMethod.PUT]: 'put',
  [RequestMethod.DELETE]: 'delete',
  [RequestMethod.PATCH]: 'patch',
  [RequestMethod.OPTIONS]: 'options',
  [RequestMethod.HEAD]: 'head',
};

function normalizePath(prefix, routePath) {
  const cleanPrefix = String(prefix ?? '').replace(/^\/+|\/+$/g, '');
  const cleanRoute = String(routePath ?? '').replace(/^\/+|\/+$/g, '');
  const combined = [cleanPrefix, cleanRoute].filter(Boolean).join('/');
  const withSlash = `/${combined}`;
  return withSlash.replace(/:([A-Za-z0-9_]+)/g, '{$1}');
}

function extractExpressRoutes(expressApp) {
  const router = expressApp.router ?? expressApp._router;
  assert.ok(router?.stack, 'Express router stack must be accessible');

  const discovered = new Set();
  for (const layer of router.stack) {
    if (!layer.route) continue;
    const openApiPath = layer.route.path.replace(/:([A-Za-z0-9_]+)/g, '{$1}');
    if (openApiPath.startsWith('/api/docs')) continue;

    for (const [method, enabled] of Object.entries(layer.route.methods)) {
      if (!enabled || method === '_all') continue;
      discovered.add(`${method.toLowerCase()} ${openApiPath}`);
    }
  }
  return [...discovered].sort();
}

function extractOpenApiOperations(doc) {
  const operations = [];
  for (const [pathKey, pathItem] of Object.entries(doc.paths ?? {})) {
    for (const method of [
      'get',
      'post',
      'put',
      'delete',
      'patch',
      'options',
      'head',
    ]) {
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

function collectControllerRoutes(modulesContainer) {
  const routes = new Map();
  for (const moduleRef of modulesContainer.values()) {
    for (const controllerWrapper of moduleRef.controllers.values()) {
      const metatype = controllerWrapper.metatype;
      const instance = controllerWrapper.instance;
      if (!metatype || !instance) continue;

      const controllerPath = Reflect.getMetadata(PATH_METADATA, metatype) ?? '';
      const classGuards = Reflect.getMetadata(GUARDS_METADATA, metatype) ?? [];
      const proto = Object.getPrototypeOf(instance);

      for (const propName of Object.getOwnPropertyNames(proto)) {
        if (propName === 'constructor') continue;
        const handler = proto[propName];
        if (typeof handler !== 'function') continue;

        const methodEnum = Reflect.getMetadata(METHOD_METADATA, handler);
        if (methodEnum === undefined) continue;

        const routePath = Reflect.getMetadata(PATH_METADATA, handler) ?? '';
        const methodGuards = Reflect.getMetadata(GUARDS_METADATA, handler) ?? [];
        const httpMethod = HTTP_METHODS[methodEnum];
        if (!httpMethod) continue;

        const fullPath = normalizePath(controllerPath, routePath);
        const allGuards = [...classGuards, ...methodGuards];
        const hasJwtGuard = allGuards.some(
          (g) => g === JwtAuthGuard || g?.name === 'JwtAuthGuard',
        );

        routes.set(`${httpMethod} ${fullPath}`, { hasJwtGuard });
      }
    }
  }
  return routes;
}

async function verifyOpenApiContract(app, doc, modulesContainer) {
  const expressRoutes = extractExpressRoutes(app.getHttpAdapter().getInstance());
  const openApiOps = extractOpenApiOperations(doc);
  const openApiRouteKeys = openApiOps.map((op) => op.key).sort();

  assert.deepEqual(
    openApiRouteKeys,
    expressRoutes,
    'Registered NestJS/Express routes and OpenAPI paths must match 1-to-1',
  );

  const controllerRoutes = collectControllerRoutes(modulesContainer);
  const request = supertest(app.getHttpServer());

  for (const op of openApiOps) {
    const meta = controllerRoutes.get(op.key);
    assert.ok(meta, `Controller metadata must exist for ${op.key}`);

    const securityList = op.spec.security ?? [];
    const declaresBearer = securityList.some((sec) => 'bearer' in sec);

    assert.equal(
      declaresBearer,
      meta.hasJwtGuard,
      `Security mismatch on "${op.key}": JwtAuthGuard=${meta.hasJwtGuard} vs OpenAPI bearer=${declaresBearer}`,
    );

    if (meta.hasJwtGuard) {
      assert.ok(
        doc.components?.securitySchemes?.bearer,
        'OpenAPI components.securitySchemes.bearer must be defined when bearer auth is used',
      );
      const res = await request[op.method](
        op.path.replace(/\{[^}]+\}/g, 'test'),
      );
      assert.equal(
        res.status,
        401,
        `Protected route "${op.key}" must return 401 without a token`,
      );
    }
  }

  for (const op of openApiOps) {
    const jsonSchema =
      op.spec.requestBody?.content?.['application/json']?.schema;
    if (!jsonSchema) continue;

    const resolvedSchema = jsonSchema.$ref
      ? doc.components?.schemas?.[
          jsonSchema.$ref.replace('#/components/schemas/', '')
        ]
      : jsonSchema;

    assert.ok(
      resolvedSchema && Object.keys(resolvedSchema.properties ?? {}).length > 0,
      `OpenAPI schema for "${op.key}" must expose DTO properties`,
    );

    if (!controllerRoutes.get(op.key)?.hasJwtGuard) {
      const badRes = await request[op.method](op.path).send({
        __undeclared_openapi_field__: 'should-fail',
      });
      assert.equal(
        badRes.status,
        400,
        `Endpoint "${op.key}" must reject undeclared body fields with 400`,
      );
    }
  }
}

async function createTestApp(extraControllers = []) {
  const fakeRepository = {
    findOne: async () => null,
    create: (x) => x,
    save: async (x) => x,
    delete: async () => ({}),
    createQueryBuilder: () => ({
      setLock: () => ({ where: () => ({ getOne: async () => null }) }),
    }),
  };

  const fakeDataSource = {
    options: { type: 'postgres' },
    entityMetadatas: [],
    getRepository: () => fakeRepository,
    getTreeRepository: () => fakeRepository,
    transaction: async (cb) =>
      cb({
        getRepository: () => fakeRepository,
        update: async () => ({}),
      }),
  };

  const { AppModule } = await import('../dist/app.module.js');
  const appImports = Reflect.getMetadata('imports', AppModule) ?? [];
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

  class FakeDatabaseModule {}
  Global()(FakeDatabaseModule);
  Module({
    providers: dbProviders,
    exports: dbProviders.map((p) => p.provide),
  })(FakeDatabaseModule);

  const moduleBuilder = Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
      FakeDatabaseModule,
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
    .useValue(fakeRepository);

  const moduleRef = await moduleBuilder.compile();
  const app = moduleRef.createNestApplication();
  configureGlobalValidation(app);
  const doc = createOpenApiDocument(app);
  await app.init();

  return { app, doc, modulesContainer: app.get(ModulesContainer) };
}

test('OpenAPI description agrees with registered server routes, guards, and DTO validation', async (t) => {
  const { app, doc, modulesContainer } = await createTestApp();
  t.after(async () => {
    await app.close();
  });

  await verifyOpenApiContract(app, doc, modulesContainer);

  assert.ok(
    doc.paths['/health']?.get?.responses?.['200'],
    'GET /health must document 200',
  );
  const healthRes = await supertest(app.getHttpServer()).get('/health');
  assert.equal(healthRes.status, 200);
});

test('Contract check fails when a route or guard disagrees with OpenAPI', async () => {
  class UndocumentedController {
    hidden() {
      return 'secret';
    }
  }
  Controller('drift')(UndocumentedController);
  Get('hidden')(
    UndocumentedController.prototype,
    'hidden',
    Object.getOwnPropertyDescriptor(UndocumentedController.prototype, 'hidden'),
  );
  ApiExcludeEndpoint()(
    UndocumentedController.prototype,
    'hidden',
    Object.getOwnPropertyDescriptor(UndocumentedController.prototype, 'hidden'),
  );

  const { app: app1, doc: doc1, modulesContainer: mc1 } = await createTestApp([
    UndocumentedController,
  ]);
  try {
    await assert.rejects(
      () => verifyOpenApiContract(app1, doc1, mc1),
      /Registered NestJS\/Express routes and OpenAPI paths must match 1-to-1/,
    );
  } finally {
    await app1.close();
  }

  class GuardDriftController {
    openApiSaysBearerWithoutGuard() {
      return 'ok';
    }
  }
  Controller('drift')(GuardDriftController);
  Get('unguarded')(
    GuardDriftController.prototype,
    'openApiSaysBearerWithoutGuard',
    Object.getOwnPropertyDescriptor(
      GuardDriftController.prototype,
      'openApiSaysBearerWithoutGuard',
    ),
  );
  ApiBearerAuth()(
    GuardDriftController.prototype,
    'openApiSaysBearerWithoutGuard',
    Object.getOwnPropertyDescriptor(
      GuardDriftController.prototype,
      'openApiSaysBearerWithoutGuard',
    ),
  );

  const { app: app2, doc: doc2, modulesContainer: mc2 } = await createTestApp([
    GuardDriftController,
  ]);
  try {
    await assert.rejects(
      () => verifyOpenApiContract(app2, doc2, mc2),
      /Security mismatch on "get \/drift\/unguarded"/,
    );
  } finally {
    await app2.close();
  }
});
