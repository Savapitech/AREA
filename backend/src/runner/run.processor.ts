import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Job } from 'bullmq';
import { In, Repository } from 'typeorm';
import { RUNS_QUEUE, type RunJob } from '../queue/runs-queue';
import { Run, type RunStatus } from '../workflows/entities/run.entity';

/**
 * Consumes the queue of the runs, in the runners only: the server puts runs
 * in the queue and never executes them.
 */
@Processor(RUNS_QUEUE)
export class RunProcessor extends WorkerHost {
  private readonly logger = new Logger(RunProcessor.name);

  constructor(@InjectRepository(Run) private readonly runs: Repository<Run>) {
    super();
  }

  async process(job: Job<RunJob>): Promise<void> {
    const { runId } = job.data;
    if (!(await this.claim(runId))) {
      this.logger.log(`Run ${runId} skipped: already finished or deleted`);
      return;
    }
    // The nodes of the workflow are walked here (#68).
    await this.finish(runId, 'succeeded');
  }

  /**
   * Marks the run as running. A run still running was taken by a runner that
   * died: BullMQ delivers it again and it is taken back. A finished run is
   * never executed a second time, and neither is the run of a deleted workflow.
   */
  private async claim(runId: string): Promise<boolean> {
    const { affected } = await this.runs.update(
      { id: runId, status: In<RunStatus>(['queued', 'running']) },
      { status: 'running', startedAt: new Date() },
    );
    return affected === 1;
  }

  private async finish(runId: string, status: RunStatus): Promise<void> {
    await this.runs.update({ id: runId }, { status, finishedAt: new Date() });
  }
}
