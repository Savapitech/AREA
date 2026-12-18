import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { NodesModule } from '../nodes/nodes.module';
import { QueueModule } from '../queue/queue.module';
import { RunsModule } from '../runs/runs.module';
import { Workflow } from '../workflows/entities/workflow.entity';
import { PollingState } from './entities/polling-state.entity';
import { PollingSchedulerService } from './polling-scheduler.service';
import { PollingStateService } from './polling-state.service';
import { PollingService } from './polling.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Workflow, PollingState]),
    NodesModule,
    QueueModule,
    RunsModule,
  ],
  providers: [PollingStateService, PollingService, PollingSchedulerService],
  exports: [PollingService, PollingStateService, PollingSchedulerService],
})
export class HooksModule {}
