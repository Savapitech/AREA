import { randomUUID } from 'node:crypto';
import { InjectQueue } from '@nestjs/bullmq';
import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import type { Queue } from 'bullmq';
import { Repository } from 'typeorm';
import { RUNS_QUEUE } from '../queue/runs-queue';
import { Node } from '../workflows/entities/node.entity';
import { Workflow } from '../workflows/entities/workflow.entity';
import { PollingService } from './polling.service';

export const DEFAULT_POLL_INTERVAL_MS = 60_000;

/**
 * Redis key holding the application-level distributed mutex for hook polling.
 *
 * When multiple NestJS backend replicas run concurrently in Kubernetes, only
 * the replica holding this short-lived mutex polls third-party APIs (GitHub,
 * Spotify, Discord, etc.) on a given tick so each external event triggers at
 * most one workflow run (Issue #157). This mutex only coordinates AREA backend
 * pods and does not manage Redis replication or master election.
 */
export const POLLING_MUTEX_KEY = 'area:hooks:polling-mutex';

const ACQUIRE_OR_RENEW_MUTEX_LUA = `
local current = redis.call("GET", KEYS[1])
if (not current) or (current == ARGV[1]) then
  redis.call("SET", KEYS[1], ARGV[1], "PX", ARGV[2])
  return 1
end
return 0
`;

const RELEASE_MUTEX_LUA = `
if redis.call("GET", KEYS[1]) == ARGV[1] then
  return redis.call("DEL", KEYS[1])
end
return 0
`;

@Injectable()
export class PollingSchedulerService
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(PollingSchedulerService.name);
  private readonly instanceId = randomUUID();
  private readonly inFlight = new Set<string>();
  private redisCommandsRegistered = false;
  private clock: NodeJS.Timeout | null = null;
  private startedAt: Date | null = null;
  private lastTickAt: Date | null = null;

  constructor(
    @InjectRepository(Workflow)
    private readonly workflows: Repository<Workflow>,
    private readonly config: ConfigService,
    private readonly pollingService: PollingService,
    @Optional()
    @InjectQueue(RUNS_QUEUE)
    private readonly runsQueue?: Queue,
  ) {}

  onApplicationBootstrap(): void {
    this.start();
  }

  onApplicationShutdown(): void {
    this.stop();
    void this.releasePollingMutex().catch(() => undefined);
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

  private getPollingMutexTtlMs(): number {
    return Math.max(this.getPollIntervalMs() * 2, 15_000);
  }

  private async getRedisClient() {
    if (!this.runsQueue) {
      return null;
    }
    const client = await this.runsQueue.getBackend().client;
    if (!this.redisCommandsRegistered) {
      client.defineCommand('areaAcquirePollingMutex', {
        numberOfKeys: 1,
        lua: ACQUIRE_OR_RENEW_MUTEX_LUA,
      });
      client.defineCommand('areaReleasePollingMutex', {
        numberOfKeys: 1,
        lua: RELEASE_MUTEX_LUA,
      });
      this.redisCommandsRegistered = true;
    }
    return client;
  }

  private async tryAcquirePollingMutex(): Promise<boolean> {
    const client = await this.getRedisClient();
    if (!client) {
      return true;
    }

    const result: unknown = await client.runCommand(
      'areaAcquirePollingMutex',
      [
        POLLING_MUTEX_KEY,
        this.instanceId,
        String(this.getPollingMutexTtlMs()),
      ],
    );
    return Number(result) === 1;
  }

  private async releasePollingMutex(): Promise<void> {
    const client = await this.getRedisClient();
    if (!client) {
      return;
    }

    await client.runCommand('areaReleasePollingMutex', [
      POLLING_MUTEX_KEY,
      this.instanceId,
    ]);
  }

  async tick(): Promise<number> {
    const hasMutex = await this.tryAcquirePollingMutex();
    if (!hasMutex) {
      this.lastTickAt = new Date();
      return 0;
    }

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
