import { setTimeout as sleep } from 'node:timers/promises';
import * as effects from './effects.mjs';

const adapter = await import(`./adapters/${process.env.ADAPTER}.mjs`);
const queue = await adapter.open();
const jobMs = Number(process.env.JOB_MS ?? 0);

const stop = await queue.work(Number(process.env.CONCURRENCY ?? 1), async ({ id }) => {
  await effects.record(id);
  if (jobMs) await sleep(jobMs);
});
process.send?.('ready');

process.on('SIGTERM', async () => {
  await stop();
  await queue.close();
  await effects.end();
  process.exit(0);
});
