import { join } from 'node:path';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from './users/entities/user.entity';
import { ExternalIdentity } from './users/entities/external-identity.entity';
import { ServiceSubscription } from './connections/entities/service-subscription.entity';
import { Workflow } from './workflows/entities/workflow.entity';
import { Node } from './workflows/entities/node.entity';
import { NodeResult } from './workflows/entities/node-result.entity';
import { Edge } from './workflows/entities/edge.entity';
import { Run } from './workflows/entities/run.entity';
import { AuthModule } from './auth/auth.module';
import { HealthModule } from './health/health.module';
import { NodesModule } from './nodes/nodes.module';
import { DebugModule } from './services/debug/debug.module';
import { OauthModule } from './oauth/oauth.module';
import { OpenApiModule } from './openapi/openapi.module';

import { RunsModule } from './runs/runs.module';
import { WorkflowsModule } from './workflows/workflows.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),

    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres',
        host: config.getOrThrow<string>('DB_HOST'),
        port: Number(config.getOrThrow<string>('DB_PORT')),
        username: config.getOrThrow<string>('DB_USER'),
        password: config.getOrThrow<string>('DB_PASSWORD'),
        database: config.getOrThrow<string>('DB_NAME'),
        autoLoadEntities: true,
        synchronize: false,
        // Pending migrations run when the server starts, so a fresh database
        // (Docker Compose, CI) gets its tables without a manual step.
        migrations: [join(__dirname, 'database/migrations/*.js')],
        migrationsRun: true,
      }),
    }),

    TypeOrmModule.forFeature([
      User,
      ExternalIdentity,
      ServiceSubscription,
      Workflow,
      Node,
      NodeResult,
      Edge,
      Run,
    ]),
    OpenApiModule,
    AuthModule,
    HealthModule,
    NodesModule,
    DebugModule,
    OauthModule,
    RunsModule,
    WorkflowsModule,
  ],
  controllers: [],
  providers: [],
})
export class AppModule {}
