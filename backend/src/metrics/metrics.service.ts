import { Injectable } from '@nestjs/common';
import { Counter, Histogram, Registry } from 'prom-client';

/** How a run ended, the only label of the metrics. */
export type FinishedRunStatus = 'succeeded' | 'failed';

const STATUSES: FinishedRunStatus[] = ['succeeded', 'failed'];

/**
 * The numbers that Prometheus reads: how many runs finished and how long they
 * took. A label holds a status and nothing else, never a user or a workflow.
 */
@Injectable()
export class MetricsService {
  private readonly registry = new Registry();

  private readonly runsFinished = new Counter({
    name: 'area_runs_finished_total',
    help: 'Runs finished by this process, by final status.',
    labelNames: ['status'],
    registers: [this.registry],
  });

  private readonly runDuration = new Histogram({
    name: 'area_run_duration_seconds',
    help: 'Time a run took in a runner, by final status.',
    labelNames: ['status'],
    buckets: [0.1, 0.5, 1, 2.5, 5, 10, 30, 60, 300],
    registers: [this.registry],
  });

  constructor() {
    for (const status of STATUSES) {
      this.runsFinished.inc({ status }, 0);
      this.runDuration.zero({ status });
    }
  }
  recordRun(status: FinishedRunStatus, durationSeconds: number): void {
    this.runsFinished.inc({ status });
    this.runDuration.observe({ status }, durationSeconds);
  }

  metrics(): Promise<string> {
    return this.registry.metrics();
  }
  get contentType(): string {
    return this.registry.contentType;
  }
}
