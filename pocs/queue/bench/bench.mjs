import { fork } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import * as effects from './effects.mjs';

const names = process.argv.slice(2).length ? process.argv.slice(2) : ['bullmq', 'pgboss'];

function startWorker(adapter, concurrency, jobMs) {
  const child = fork(new URL('./worker.mjs', import.meta.url), {
    env: { ...process.env, ADAPTER: adapter, CONCURRENCY: String(concurrency), JOB_MS: String(jobMs) },
  });
  return once(child, 'message').then(() => child);
}

async function stopWorker(child) {
  child.kill('SIGTERM');
  await once(child, 'exit');
}

async function waitFor(check, timeoutMs) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (await check()) return true;
    await sleep(100);
  }
  return false;
}

const jobs = (from, count) => Array.from({ length: count }, (_, i) => ({ id: from + i }));
const seconds = (ms) => `${(ms / 1000).toFixed(1)} s`;
const percentile = (values, p) => [...values].sort((a, b) => a - b)[Math.floor((values.length - 1) * p)];

async function stoppedWorker(name, queue) {
  await queue.clear();
  await effects.reset();
  let worker = await startWorker(name, 5, 0);
  await queue.enqueue(jobs(0, 10));
  await waitFor(async () => (await effects.done()) === 10, 30_000);
  await stopWorker(worker);

  await queue.enqueue(jobs(10, 100));
  await sleep(1000);
  const waiting = await queue.pending();
  worker = await startWorker(name, 5, 0);
  const finished = await waitFor(async () => (await effects.done()) === 110, 60_000);
  await stopWorker(worker);
  const s = await effects.summary(110);
  return { 'Worker stopped, 100 jobs queued, restarted': `${waiting} waited, ${s.lost} lost, ${s.duplicated} run twice${finished ? '' : ' (timeout)'}` };
}

async function killedWorker(name, queue) {
  await queue.clear();
  await effects.reset();
  await queue.enqueue(jobs(0, 100));
  const worker = await startWorker(name, 5, 300);
  await waitFor(async () => (await effects.done()) >= 30, 60_000);
  worker.kill('SIGKILL');
  const killedAt = Date.now();
  await once(worker, 'exit');

  const next = await startWorker(name, 5, 300);
  const finished = await waitFor(
    async () => (await effects.done()) === 100 && (await queue.pending()) === 0,
    180_000,
  );
  const redelivered = await effects.firstRedelivery();
  await stopWorker(next);
  const s = await effects.summary(100);
  return {
    'Worker killed mid-job: jobs lost / run twice': `${s.lost} lost, ${s.duplicated} run twice${finished ? '' : ' (timeout)'}`,
    'Worker killed: delay before its jobs run again': redelivered ? seconds(redelivered - killedAt) : 'never',
  };
}

async function scaling(name, queue) {
  const result = {};
  for (const count of [1, 2]) {
    await queue.clear();
    await effects.reset();
    const workers = await Promise.all(Array.from({ length: count }, () => startWorker(name, 5, 50)));
    const start = Date.now();
    await queue.enqueue(jobs(0, 400));
    const finished = await waitFor(async () => (await effects.done()) === 400, 60_000);
    const time = Date.now() - start;
    const split = await effects.perWorker();
    await Promise.all(workers.map(stopWorker));
    result[`400 jobs of 50 ms, ${count} worker${count > 1 ? 's' : ''} x 5`] =
      `${finished ? seconds(time) : 'timeout after 60 s'}${count > 1 ? ` (split ${split.join(' / ')})` : ''}`;
  }
  return result;
}

async function throughput(name, queue) {
  await queue.clear();
  const count = 10_000;
  let handled = 0;
  const start = Date.now();
  await queue.enqueue(jobs(0, count));
  const enqueued = Date.now() - start;
  const stop = await queue.work(50, async () => {
    handled++;
  });
  const finished = await waitFor(async () => handled >= count, 300_000);
  const total = Date.now() - start;
  await stop();
  return {
    'Enqueue 10 000 jobs': seconds(enqueued),
    'Enqueue and run 10 000 empty jobs': finished
      ? `${seconds(total)} (${Math.round(count / (total / 1000))} jobs/s)`
      : `timeout, ${handled} run in ${seconds(total)}`,
  };
}

async function latency(name, queue, label) {
  await queue.clear();
  const samples = [];
  let resolve;
  const stop = await queue.work(1, async ({ sentAt }) => {
    samples.push(Date.now() - sentAt);
    resolve();
  });
  await sleep(500);
  for (let i = 0; i < 30; i++) {
    const handled = new Promise((r) => (resolve = r));
    await queue.enqueue([{ id: i, sentAt: Date.now() }]);
    if ((await Promise.race([handled.then(() => true), sleep(10_000).then(() => false)])) === false) {
      samples.push(Infinity);
    }
    await sleep(50);
  }
  await stop();
  return { [label]: `p50 ${percentile(samples, 0.5)} ms, p95 ${percentile(samples, 0.95)} ms` };
}

const step = (name, text) => console.error(`[${name}] ${text}`);

for (const name of names) {
  const adapter = await import(`./adapters/${name}.mjs`);
  const queue = await adapter.open();
  const rows = {};
  for (const [label, scenario] of [
    ['worker stopped', stoppedWorker],
    ['worker killed', killedWorker],
    ['scaling', scaling],
    ['throughput', throughput],
    ['latency', (n, q) => latency(n, q, 'Latency, enqueue to start')],
  ]) {
    step(name, label);
    Object.assign(rows, await scenario(name, queue));
  }
  await queue.close();
  if (name === 'pgboss') {
    const polling = await adapter.open({ notify: false });
    step(name, 'latency with polling');
    Object.assign(rows, await latency(name, polling, 'Latency, polling every 2 s (default, no LISTEN/NOTIFY)'));
    await polling.close();
  }

  console.log(`\n### ${adapter.label}\n`);
  console.log('| Scenario | Result |\n| -------- | ------ |');
  for (const [scenario, result] of Object.entries(rows)) console.log(`| ${scenario} | ${result} |`);
}
await effects.end();
