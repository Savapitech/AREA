import { ConfigService } from '@nestjs/config';

export interface RedisSentinelNode {
  host: string;
  port: number;
}

/** Connection options handed to BullMQ (ioredis). */
export type RedisConnectionOptions =
  | { host: string; port: number; password: string }
  | {
      sentinels: RedisSentinelNode[];
      name: string;
      password: string;
      sentinelPassword: string;
    };

const DEFAULT_SENTINEL_PORT = 26379;
const DEFAULT_MASTER_SET = 'mymaster';

/**
 * Parses `host:port,host:port` into sentinel nodes. The port defaults to 26379.
 */
export function parseSentinels(raw: string): RedisSentinelNode[] {
  return raw
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry !== '')
    .map((entry) => {
      const separator = entry.lastIndexOf(':');
      if (separator === -1) {
        return { host: entry, port: DEFAULT_SENTINEL_PORT };
      }
      const port = Number(entry.slice(separator + 1));
      if (!Number.isInteger(port) || port <= 0) {
        throw new Error(`Invalid REDIS_SENTINELS entry: ${entry}`);
      }
      return { host: entry.slice(0, separator), port };
    });
}

/**
 * Builds the Redis connection of the queue.
 *
 * With `REDIS_SENTINELS` set, the client asks the Sentinels which node is the
 * master and follows it after a failover: the application never elects or
 * addresses a master itself. Without it, it connects straight to `REDIS_HOST`
 * (Docker Compose, a single Redis).
 */
export function redisConnection(config: ConfigService): RedisConnectionOptions {
  const password = config.getOrThrow<string>('REDIS_PASSWORD');
  const sentinels = parseSentinels(config.get<string>('REDIS_SENTINELS') ?? '');

  if (sentinels.length > 0) {
    return {
      sentinels,
      name: config.get<string>('REDIS_SENTINEL_MASTER') ?? DEFAULT_MASTER_SET,
      password,
      sentinelPassword: password,
    };
  }

  return {
    host: config.getOrThrow<string>('REDIS_HOST'),
    port: Number(config.getOrThrow<string>('REDIS_PORT')),
    password,
  };
}
