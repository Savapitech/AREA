import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { typeOrmOptions } from '../database/typeorm-options';
import { NodesModule } from '../nodes/nodes.module';
import { QueueModule } from '../queue/queue.module';
import { DebugModule } from '../services/debug/debug.module';
import { Run } from '../workflows/entities/run.entity';
import { RunProcessor } from './run.processor';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => typeOrmOptions(config, false),
    }),
    TypeOrmModule.forFeature([Run]),
    QueueModule,
    NodesModule,
    DebugModule,
  ],
  providers: [RunProcessor],
})
export class RunnerModule {}
