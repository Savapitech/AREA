import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { QueueModule } from '../queue/queue.module';
import { User } from '../users/entities/user.entity';
import { Node } from '../workflows/entities/node.entity';
import { Run } from '../workflows/entities/run.entity';
import { Workflow } from '../workflows/entities/workflow.entity';
import { RunHistoryService } from './run-history.service';
import { RunsController } from './runs.controller';
import { RunsService } from './runs.service';

@Module({
  imports: [
    // User: the JWT guard of the controller reads the user.
    TypeOrmModule.forFeature([Run, Workflow, Node, User]),
    QueueModule,
    AuthModule,
  ],
  controllers: [RunsController],
  providers: [RunsService, RunHistoryService],
  exports: [RunsService],
})
export class RunsModule {}
