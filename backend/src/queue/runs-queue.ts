export const RUNS_QUEUE = 'runs';

/**
 * A job only carries the identifier of its run: the runner reads the rest
 * from PostgreSQL. No token and no third party data goes through Redis.
 */
export interface RunJob {
  runId: string;
}
