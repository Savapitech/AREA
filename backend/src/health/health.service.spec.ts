import type { HealthDto } from './health.dto';
import { CHECK_TIMEOUT_MS, HealthService } from './health.service';
import { ConfigService } from '@nestjs/config';

const GOOGLE_CONFIG = {
  API_URL: 'http://localhost:3000',
  FRONTEND_URL: 'http://localhost:3001',
  GOOGLE_CLIENT_ID: 'test-client-id',
  GOOGLE_CLIENT_SECRET: 'test-client-secret',
  BETTER_AUTH_SECRET: 'a'.repeat(32),
};

const never = () => new Promise<never>(() => undefined);

function setup(googleConfig = GOOGLE_CONFIG) {
  const dataSource = { query: jest.fn().mockResolvedValue([{ one: 1 }]) };
  const queue = {
    getJobCounts: jest.fn().mockResolvedValue({ waiting: 2 }),
    getWorkersCount: jest.fn().mockResolvedValue(1),
  };
  const scheduler = {
    state: jest.fn().mockReturnValue({
      running: true,
      startedAt: new Date(),
      lastTickAt: new Date(),
      intervalMs: 60_000,
    }),
  };
  const providers = {
    all: jest.fn().mockReturnValue(['github']),
    allUnavailable: jest.fn().mockReturnValue([] as string[]),
    get: jest.fn().mockReturnValue({ tokenUrl: 'https://provider.test/token' }),
  };
  const fetchMock = jest
    .spyOn(global, 'fetch')
    .mockResolvedValue(new Response(null, { status: 404 }));

  const service = new HealthService(
    dataSource as never,
    queue as never,
    scheduler as never,
    providers as never,
    new ConfigService(googleConfig),
  );

  return { service, dataSource, queue, scheduler, providers, fetchMock };
}

function find(result: HealthDto, name: string) {
  return result.checks.find((check) => check.name === name);
}

describe('HealthService', () => {
  afterEach(() => jest.restoreAllMocks());

  it('is ok when every dependency answers', async () => {
    const { service } = setup();

    const result = await service.check();

    expect(result.status).toBe('ok');
    expect(result.checks.map((check) => check.name)).toEqual([
      'database',
      'queue',
      'runners',
      'hooks',
      'oauth_github',
      'oauth_google',
    ]);
    expect(result.checks.every((check) => check.status === 'up')).toBe(true);
    expect(find(result, 'queue')?.detail).toBe('2 runs waiting');
  });

  it('names the database when it does not answer, in under a second', async () => {
    const { service, dataSource } = setup();
    dataSource.query.mockImplementation(never);

    const started = Date.now();
    const result = await service.check();

    expect(Date.now() - started).toBeLessThan(1000);
    expect(result.status).toBe('down');
    expect(find(result, 'database')).toMatchObject({
      status: 'down',
      required: true,
      detail: `no answer in ${CHECK_TIMEOUT_MS} ms`,
    });
  });

  it('never shows the error of a dependency', async () => {
    const { service, dataSource } = setup();
    dataSource.query.mockRejectedValue(
      new Error('connect ECONNREFUSED postgres://area:area_dev@postgres:5432'),
    );

    const result = await service.check();

    expect(find(result, 'database')?.detail).toBe('unreachable');
    expect(JSON.stringify(result)).not.toMatch(/area_dev|ECONNREFUSED|at /);
  });

  it('is down when the queue does not answer', async () => {
    const { service, queue } = setup();
    queue.getJobCounts.mockRejectedValue(new Error('Connection is closed.'));

    const result = await service.check();

    expect(result.status).toBe('down');
    expect(find(result, 'queue')?.status).toBe('down');
  });

  it('is degraded, not down, without any runner', async () => {
    const { service, queue } = setup();
    queue.getWorkersCount.mockResolvedValue(0);

    const result = await service.check();

    expect(result.status).toBe('degraded');
    expect(find(result, 'runners')).toMatchObject({
      status: 'down',
      required: false,
      detail: 'no runner is connected',
    });
  });

  it('is down when the hooks stopped checking the Actions', async () => {
    const { service, scheduler } = setup();
    scheduler.state.mockReturnValue({
      running: true,
      startedAt: new Date(Date.now() - 600_000),
      lastTickAt: new Date(Date.now() - 600_000),
      intervalMs: 60_000,
    });

    const result = await service.check();

    expect(result.status).toBe('down');
    expect(find(result, 'hooks')?.detail).toBe(
      'no check of the Actions for 600 s',
    );
  });

  it('is degraded when an identity provider is unreachable', async () => {
    const { service, fetchMock } = setup();
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));

    const result = await service.check();

    expect(result.status).toBe('degraded');
    expect(find(result, 'oauth_github')).toMatchObject({
      status: 'down',
      detail: 'unreachable',
    });
  });

  it('asks an identity provider at most once in the cache delay', async () => {
    const { service, fetchMock } = setup();

    await service.check();
    await service.check();

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('shows a provider without credentials, without asking it', async () => {
    const { service, providers, fetchMock } = setup();
    providers.allUnavailable.mockReturnValue(['discord']);

    const result = await service.check();

    expect(find(result, 'oauth_discord')).toEqual({
      name: 'oauth_discord',
      status: 'down',
      required: false,
      durationMs: 0,
      detail: 'not configured on the server',
    });
    expect(result.status).toBe('degraded');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('shows Google without credentials, without asking it', async () => {
    const { service, fetchMock } = setup({
      ...GOOGLE_CONFIG,
      GOOGLE_CLIENT_SECRET: '',
    });

    const result = await service.check();

    expect(find(result, 'oauth_google')).toEqual({
      name: 'oauth_google',
      status: 'down',
      required: false,
      durationMs: 0,
      detail: 'not configured on the server',
    });
    expect(result.status).toBe('degraded');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
