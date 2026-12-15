import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { Queue } from 'bullmq';
import { DataSource } from 'typeorm';
import { thirdPartyFetch } from '../common/third-party-fetch';
import { PollingSchedulerService } from '../hooks/polling-scheduler.service';
import { OAuthProviderRegistry } from '../oauth/providers/oauth-provider.registry';
import { RUNS_QUEUE } from '../queue/runs-queue';
import type { HealthCheckDto, HealthDto } from './health.dto';
import { ConfigService } from '@nestjs/config';

/** Longest wait of one check, so the whole answer stays under a second. */
export const CHECK_TIMEOUT_MS = 800;

/** A provider is asked at most once in this delay, whatever the traffic. */
export const PROVIDER_CACHE_MS = 30_000;

/** Hooks that did not check the Actions for this many intervals are down. */
const MISSED_TICKS = 3;

class CheckTimeoutError extends Error {}

/** A failure whose message is safe to show: it names no host nor secret. */
class CheckFailure extends Error {}

function withTimeout<T>(work: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new CheckTimeoutError()), CHECK_TIMEOUT_MS);
  });

  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Checks every dependency of the server one by one. Each check is bounded by
 * CHECK_TIMEOUT_MS and they run together, so the answer comes in under a
 * second even when one of them hangs. A failure is reported as "timeout" or
 * "unreachable", never with the error itself, which could name a host or a
 * connection string.
 */
/**
 * A provider without credentials on the server: shown, so that its absence
 * is visible, but not reached.
 */
function notConfigured(name: string): HealthCheckDto {
  return {
    name: `oauth_${name}`,
    status: 'down',
    required: false,
    durationMs: 0,
    detail: 'not configured on the server',
  };
}

@Injectable()
export class HealthService {
  private readonly providerCache = new Map<
    string,
    { at: number; check: HealthCheckDto }
  >();

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectQueue(RUNS_QUEUE) private readonly queue: Queue,
    private readonly scheduler: PollingSchedulerService,
    private readonly providers: OAuthProviderRegistry,
    private readonly config: ConfigService,
  ) {}

  async check(): Promise<HealthDto> {
    const checks = await Promise.all([
      this.run('database', true, async () => {
        await this.dataSource.query('SELECT 1');
      }),
      this.run('queue', true, async () => {
        const { waiting = 0 } = await this.queue.getJobCounts('waiting');
        return `${waiting} runs waiting`;
      }),
      this.run('runners', false, async () => {
        const count = await this.queue.getWorkersCount();
        if (count === 0) {
          throw new CheckFailure('no runner is connected');
        }
        return `${count} connected`;
      }),
      this.run('hooks', true, async () => this.checkHooks()),
      ...this.providers.all().map((name) => this.checkProvider(name)),
      this.isGoogleConfigured()
        ? this.checkProvider('google', 'https://oauth2.googleapis.com/token')
        : Promise.resolve(notConfigured('google')),
    ]);

    checks.push(...this.providers.allUnavailable().map(notConfigured));

    const requiredDown = checks.some((c) => c.required && c.status === 'down');
    const optionalDown = checks.some((c) => c.status === 'down');

    return {
      status: requiredDown ? 'down' : optionalDown ? 'degraded' : 'ok',
      checks,
    };
  }

  private checkHooks(): string {
    const state = this.scheduler.state();
    if (!state.running) {
      throw new CheckFailure('the hooks are stopped');
    }

    const last = state.lastTickAt ?? state.startedAt ?? new Date();
    const late = Date.now() - last.getTime();
    if (late > state.intervalMs * MISSED_TICKS) {
      throw new CheckFailure(
        `no check of the Actions for ${Math.round(late / 1000)} s`,
      );
    }
    return state.lastTickAt
      ? `Actions checked ${Math.round(late / 1000)} s ago`
      : 'waiting for the first check';
  }

  private async checkProvider(
    name: string,
    expTokenUrl?: string,
  ): Promise<HealthCheckDto> {
    const cached = this.providerCache.get(name);
    if (cached && Date.now() - cached.at < PROVIDER_CACHE_MS) {
      return cached.check;
    }

    const tokenUrl = expTokenUrl ?? this.providers.get(name).tokenUrl;
    const check = await this.run(`oauth_${name}`, false, async () => {
      // Any HTTP answer, even an error status, proves the provider answers.
      await thirdPartyFetch(tokenUrl, {
        method: 'HEAD',
        redirect: 'manual',
        signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
      });
    });

    this.providerCache.set(name, { at: Date.now(), check });
    return check;
  }

  private async run(
    name: string,
    required: boolean,
    work: () => Promise<string | void> | string,
  ): Promise<HealthCheckDto> {
    const started = Date.now();

    try {
      const detail = await withTimeout(Promise.resolve().then(work));
      return {
        name,
        status: 'up',
        required,
        durationMs: Date.now() - started,
        ...(detail ? { detail } : {}),
      };
    } catch (error: unknown) {
      return {
        name,
        status: 'down',
        required,
        durationMs: Date.now() - started,
        detail: describeFailure(error),
      };
    }
  }

  private isGoogleConfigured(): boolean {
    const keys = [
      'API_URL',
      'FRONTEND_URL',
      'GOOGLE_CLIENT_ID',
      'GOOGLE_CLIENT_SECRET',
    ];

    return (
      keys.every((key) => Boolean(this.config.get<string>(key)?.trim())) &&
      (this.config.get<string>('BETTER_AUTH_SECRET')?.trim().length ?? 0) >= 32
    );
  }
}

function describeFailure(error: unknown): string {
  if (error instanceof CheckTimeoutError) {
    return `no answer in ${CHECK_TIMEOUT_MS} ms`;
  }
  if (error instanceof Error && error.name === 'TimeoutError') {
    return `no answer in ${CHECK_TIMEOUT_MS} ms`;
  }
  if (error instanceof CheckFailure) {
    return error.message;
  }
  return 'unreachable';
}
