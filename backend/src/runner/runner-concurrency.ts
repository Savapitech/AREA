import type { ConfigService } from '@nestjs/config';

/** As many as the connections of a process to PostgreSQL (the default of pg). */
const DEFAULT_CONCURRENCY = 10;

/** Number of runs that a runner executes at once, from RUNNER_CONCURRENCY. */
export function runnerConcurrency(config: ConfigService): number {
  const value = config.get<string>('RUNNER_CONCURRENCY');
  if (value === undefined) return DEFAULT_CONCURRENCY;
  if (!/^[1-9]\d*$/.test(value)) {
    throw new Error(
      `RUNNER_CONCURRENCY must be a whole number above 0, not "${value}"`,
    );
  }
  return Number(value);
}
