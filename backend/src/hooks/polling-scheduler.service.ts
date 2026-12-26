import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Node } from '../workflows/entities/node.entity';
import { Workflow } from '../workflows/entities/workflow.entity';
import { PollingService } from './polling.service';

export const DEFAULT_POLL_INTERVAL_MS = 60_000;

/**
 * Fixed PostgreSQL advisory lock key ensuring only one backend replica polls
 * action nodes at a time. Because it is a session-level lock, PostgreSQL
 * releases it automatically if the polling pod crashes or disconnects.
 */
export const POLLING_ADVISORY_LOCK_KEY = 70117011;

@Injectable()
export class PollingSchedulerService
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(PollingSchedulerService.name);
  private readonly inFlight = new Set<string>();
  private clock: NodeJS.Timeout | null = null;
  private startedAt: Date | null = null;
  private lastTickAt: Date | null = null;

  constructor(
    @InjectRepository(Workflow)
    private readonly workflows: Repository<Workflow>,
    private readonly config: ConfigService,
    private readonly pollingService: PollingService,
    @Optional()
    @InjectDataSource()
    private readonly dataSource?: DataSource,
  ) {}

  onApplicationBootstrap(): void {
    this.start();
  }

  onApplicationShutdown(): void {
    this.stop();
  }

  /** Whether the hooks run, and when they last checked the Actions. */
  state(): {
    running: boolean;
    startedAt: Date | null;
    lastTickAt: Date | null;
    intervalMs: number;
  } {
    return {
      running: this.clock !== null,
      startedAt: this.startedAt,
      lastTickAt: this.lastTickAt,
      intervalMs: this.getPollIntervalMs(),
    };
  }

  private getPollIntervalMs(): number {
    const raw = this.config.get<string>('POLL_INTERVAL_MS');
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0
      ? parsed
      : DEFAULT_POLL_INTERVAL_MS;
  }

  private start(): void {
    if (this.clock) {
      return;
    }

    const runTick = () => {
      void this.tick().catch((error: unknown) => {
        const message =
          error instanceof Error ? error.message : 'Unknown polling error';
        this.logger.warn(`Polling tick failed: ${message}`);
      });
    };

    this.startedAt = new Date();
    this.clock = setInterval(runTick, this.getPollIntervalMs());
  }

  private stop(): void {
    if (this.clock) {
      clearInterval(this.clock);
      this.clock = null;
    }
  }

  async tick(): Promise<number> {
    if (!this.dataSource) {
      return this.runTickWork();
    }

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    let locked = false;

    try {
      const rows = (await queryRunner.query(
        'SELECT pg_try_advisory_lock($1) AS locked',
        [POLLING_ADVISORY_LOCK_KEY],
      )) as Array<{ locked: boolean }>;
      locked = Boolean(rows[0]?.locked);

      if (!locked) {
        this.lastTickAt = new Date();
        return 0;
      }

      return await this.runTickWork();
    } finally {
      if (locked) {
        await queryRunner
          .query('SELECT pg_advisory_unlock($1)', [POLLING_ADVISORY_LOCK_KEY])
          .catch((error: unknown) => {
            const message =
              error instanceof Error ? error.message : 'Unknown unlock error';
            this.logger.warn(
              `Failed to release polling advisory lock: ${message}`,
            );
          });
      }
      await queryRunner.release();
    }
  }

  private async runTickWork(): Promise<number> {
    const activeWorkflows = await this.workflows.find({
      where: { enabled: true },
      relations: { nodes: true },
    });

    const tasks: Promise<void>[] = [];

    for (const workflow of activeWorkflows) {
      const actionNodes = (workflow.nodes ?? []).filter(
        (node) => node.type === 'action',
      );

      for (const actionNode of actionNodes) {
        if (this.inFlight.has(actionNode.id)) {
          continue;
        }

        this.inFlight.add(actionNode.id);
        const task = (async () => {
          try {
            await this.pollAction(workflow, actionNode);
          } catch (error: unknown) {
            const message =
              error instanceof Error ? error.message : 'Unknown polling error';
            this.logger.warn(
              `Polling failed for workflow ${workflow.id} / node ${actionNode.id}: ${message}`,
            );
          } finally {
            this.inFlight.delete(actionNode.id);
          }
        })();

        tasks.push(task);
      }
    }

    await Promise.allSettled(tasks);
    this.lastTickAt = new Date();
    return tasks.length;
  }

  protected async pollAction(
    workflow: Workflow,
    actionNode: Node,
  ): Promise<void> {
    await this.pollingService.pollNode(workflow, actionNode);
  }
}
