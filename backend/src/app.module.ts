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
import { LogicModule } from './services/logic/logic.module';
import { OauthModule } from './oauth/oauth.module';
import { GithubModule } from './services/github/github.module';
import { DiscordModule } from './services/discord/discord.module';
import { TelegramModule } from './services/telegram/telegram.module';
import { NotionModule } from './services/notion/notion.module';
import { SpotifyModule } from './services/spotify/spotify.module';
import { OpenApiModule } from './openapi/openapi.module';
import { HooksModule } from './hooks/hooks.module';
import { RunsModule } from './runs/runs.module';
import { WorkflowsModule } from './workflows/workflows.module';
import { typeOrmOptions } from './database/typeorm-options';
import { GmailModule } from './services/gmail/gmail.module';
import { TodoistModule } from './services/todoist/todoist.module';
import { GoogleCalendarModule } from './services/google-calendar/google-calendar.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),

    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      // Pending migrations run when the server starts, so a fresh database
      // (Docker Compose, CI) gets its tables without a manual step.
      useFactory: (config: ConfigService) => typeOrmOptions(config, true),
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
    LogicModule,
    OauthModule,
    GithubModule,
    DiscordModule,
    TelegramModule,
    NotionModule,
    TodoistModule,
    SpotifyModule,
    GmailModule,
    GoogleCalendarModule,
    RunsModule,
    HooksModule,
    WorkflowsModule,
  ],
  controllers: [],
  providers: [],
})
export class AppModule {}
