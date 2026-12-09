import { InjectQueue } from '@nestjs/bullmq';
import {
  Injectable,
  Logger,
  NotFoundException,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Queue } from 'bullmq';
import { LessThan, Repository } from 'typeorm';
import { RUNS_QUEUE, type RunJob } from '../queue/runs-queue';
import { Run } from '../workflows/entities/run.entity';
import { Workflow } from '../workflows/entities/workflow.entity';

/** A run still queued in the database after this delay was maybe never put in the queue. */
export const REQUEUE_AFTER_MS = 60_000;
const REQUEUE_BATCH = 500;
export const PUSH_TIMEOUT_MS = 5_000;

/**
 * Starts the runs of the workflows. The hooks call enqueue() when an Action
 * is detected: the run is recorded, put in the queue, and executed later by a
 * runner. Nothing of the workflow runs here.
 */
@Injectable()
export class RunsService
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(RunsService.name);
  private timer?: NodeJS.Timeout;

  constructor(
    @InjectRepository(Run) private readonly runs: Repository<Run>,
    @InjectRepository(Workflow)
    private readonly workflows: Repository<Workflow>,
    @InjectQueue(RUNS_QUEUE) private readonly queue: Queue<RunJob>,
  ) {}

  /**
   * Records a run of an enabled workflow and puts it in the queue. If the
   * queue cannot be reached, the run stays recorded as queued and
   * requeueStale() puts it in the queue later: it is never lost.
   */
  async enqueue(
    workflowId: string,
    event: Record<string, unknown>,
  ): Promise<Run> {
    const workflow = await this.workflows.findOne({
      where: { id: workflowId, enabled: true },
      select: { id: true },
    });
    if (!workflow) {
      throw new NotFoundException(
        `Workflow ${workflowId} not found or disabled`,
      );
    }

    const run = await this.runs.save(
      this.runs.create({ workflowId, status: 'queued', event }),
    );
    try {
      await this.push(run.id);
    } catch (error) {
      this.logger.warn(
        `Run ${run.id} recorded but not queued yet: ${(error as Error).message}`,
      );
    }
    return run;
  }

  /**
   * Puts back in the queue the runs recorded as queued for more than
   * REQUEUE_AFTER_MS
   */
  async requeueStale(now = new Date()): Promise<number> {
    const stale = await this.runs.find({
      where: {
        status: 'queued',
        createdAt: LessThan(new Date(now.getTime() - REQUEUE_AFTER_MS)),
      },
      select: { id: true },
      order: { createdAt: 'ASC' },
      take: REQUEUE_BATCH,
    });
    for (const run of stale) await this.push(run.id);
    return stale.length;
  }

  onApplicationBootstrap(): void {
    const sweep = () =>
      this.requeueStale().catch((error: Error) =>
        this.logger.warn(`Requeue of stale runs failed: ${error.message}`),
      );
    void sweep();
    this.timer = setInterval(() => void sweep(), REQUEUE_AFTER_MS);
  }

  onApplicationShutdown(): void {
    clearInterval(this.timer);
  }

  private async push(runId: string): Promise<void> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () =>
          reject(new Error(`no answer from Redis in ${PUSH_TIMEOUT_MS} ms`)),
        PUSH_TIMEOUT_MS,
      );
    });
    try {
      // If Redis answers after the timeout, the job is added then: the same
      // job id keeps the catch-up from adding it a second time.
      await Promise.race([
        this.queue.add(
          'run',
          { runId },
          { jobId: runId, removeOnComplete: true, removeOnFail: 1000 },
        ),
        timeout,
      ]);
    } finally {
      clearTimeout(timer);
    }
  }
}
