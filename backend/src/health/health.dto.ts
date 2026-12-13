import { ApiProperty } from '@nestjs/swagger';

export type HealthStatus = 'ok' | 'degraded' | 'down';
export type CheckStatus = 'up' | 'down';

/** State of one dependency of the server. */
export class HealthCheckDto {
  /**
   * Dependency: database, queue, runners, hooks, or oauth_<service> for an
   * identity provider.
   * @example "database"
   */
  name!: string;

  /**
   * Whether the dependency answered in time.
   * @example "up"
   */
  @ApiProperty({ enum: ['up', 'down'] })
  status!: CheckStatus;

  /**
   * True when the product cannot work without it: its failure makes the
   * whole answer down.
   * @example true
   */
  required!: boolean;

  /**
   * Time the check took, in milliseconds.
   * @example 3
   */
  durationMs!: number;

  /**
   * What was observed, or why the dependency is down. Never a secret, a
   * connection string or a stack trace.
   * @example "2 connected"
   */
  detail?: string;
}

/** State of the server and of each of its dependencies. */
export class HealthDto {
  /**
   * ok when every dependency is up, degraded when an optional one is down,
   * down when a required one is down.
   * @example "ok"
   */
  @ApiProperty({ enum: ['ok', 'degraded', 'down'] })
  status!: HealthStatus;

  /** One entry per dependency. */
  @ApiProperty({
    type: [HealthCheckDto],
    example: [
      { name: 'database', status: 'up', required: true, durationMs: 3 },
      { name: 'queue', status: 'up', required: true, durationMs: 1 },
      {
        name: 'runners',
        status: 'up',
        required: false,
        durationMs: 2,
        detail: '1 connected',
      },
      {
        name: 'hooks',
        status: 'up',
        required: true,
        durationMs: 0,
        detail: 'Actions checked 12 s ago',
      },
      { name: 'oauth_github', status: 'up', required: false, durationMs: 87 },
    ],
  })
  checks!: HealthCheckDto[];
}
