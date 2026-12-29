import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { typeOrmOptions } from '../database/typeorm-options';
import { NodesModule } from '../nodes/nodes.module';
import { QueueModule } from '../queue/queue.module';
import { DebugModule } from '../services/debug/debug.module';
import { LogicModule } from '../services/logic/logic.module';
import { NodeResult } from '../workflows/entities/node-result.entity';
import { Run } from '../workflows/entities/run.entity';
import { RunExecutor } from './run-executor';
import { RunProcessor } from './run.processor';
import { DiscordModule } from '../services/discord/discord.module';
import { GithubModule } from '../services/github/github.module';
import { TelegramModule } from '../services/telegram/telegram.module';
import { NotionModule } from '../services/notion/notion.module';
import { SpotifyModule } from '../services/spotify/spotify.module';
import { GmailModule } from '../services/gmail/gmail.module';
import { TodoistModule } from '../services/todoist/todoist.module';
import { GoogleCalendarModule } from '../services/google-calendar/google-calendar.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => typeOrmOptions(config, false),
    }),
    TypeOrmModule.forFeature([Run, NodeResult]),
    QueueModule,
    NodesModule,
    DebugModule,
    LogicModule,
    DiscordModule,
    GmailModule,
    GithubModule,
    TelegramModule,
    NotionModule,
    SpotifyModule,
    TodoistModule,
    GoogleCalendarModule,
  ],
  providers: [RunProcessor, RunExecutor],
})
export class RunnerModule {}
