import type { ConfigService } from '@nestjs/config';
import { parseSentinels, redisConnection } from './redis-connection';

function configOf(values: Record<string, string>): ConfigService {
  return {
    get: (key: string) => values[key],
    getOrThrow: (key: string) => {
      if (values[key] === undefined) {
        throw new Error(`Configuration key "${key}" does not exist`);
      }
      return values[key];
    },
  } as unknown as ConfigService;
}

describe('parseSentinels', () => {
  it('parses host:port pairs and defaults the port to 26379', () => {
    expect(parseSentinels('redis-node-0:26379, redis-node-1')).toEqual([
      { host: 'redis-node-0', port: 26379 },
      { host: 'redis-node-1', port: 26379 },
    ]);
  });

  it('returns no sentinel for an empty value', () => {
    expect(parseSentinels('')).toEqual([]);
    expect(parseSentinels(' , ')).toEqual([]);
  });

  it('rejects an invalid port', () => {
    expect(() => parseSentinels('redis:abc')).toThrow(
      'Invalid REDIS_SENTINELS entry',
    );
  });
});

describe('redisConnection', () => {
  const base = {
    REDIS_HOST: 'redis',
    REDIS_PORT: '6379',
    REDIS_PASSWORD: 'secret',
  };

  it('connects straight to REDIS_HOST without sentinels', () => {
    expect(redisConnection(configOf(base))).toEqual({
      host: 'redis',
      port: 6379,
      password: 'secret',
    });
  });

  it('asks the sentinels for the master when REDIS_SENTINELS is set', () => {
    expect(
      redisConnection(
        configOf({
          REDIS_PASSWORD: 'secret',
          REDIS_SENTINELS: 'redis-node-0:26379,redis-node-1:26379',
          REDIS_SENTINEL_MASTER: 'areaset',
        }),
      ),
    ).toEqual({
      sentinels: [
        { host: 'redis-node-0', port: 26379 },
        { host: 'redis-node-1', port: 26379 },
      ],
      name: 'areaset',
      password: 'secret',
      sentinelPassword: 'secret',
    });
  });

  it('uses the default master set name', () => {
    const connection = redisConnection(
      configOf({ REDIS_PASSWORD: 'secret', REDIS_SENTINELS: 'sentinel:26379' }),
    );
    expect('name' in connection && connection.name).toBe('mymaster');
  });
});
