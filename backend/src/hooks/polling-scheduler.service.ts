import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Node } from '../workflows/entities/node.entity';
import { Workflow } from '../workflows/entities/workflow.entity';
import { PollingService } from './polling.service';

export const DEFAULT_POLL_INTERVAL_MS = 60_000;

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
