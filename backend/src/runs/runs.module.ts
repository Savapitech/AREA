import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { QueueModule } from '../queue/queue.module';
import { Run } from '../workflows/entities/run.entity';
import { Workflow } from '../workflows/entities/workflow.entity';
import { RunsService } from './runs.service';

@Module({
  imports: [TypeOrmModule.forFeature([Run, Workflow]), QueueModule],
  providers: [RunsService],
  exports: [RunsService],
})
export class RunsModule {}
