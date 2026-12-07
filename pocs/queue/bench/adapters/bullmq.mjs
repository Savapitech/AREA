import { Queue, Worker } from 'bullmq';

const NAME = 'runs';
const connection = {
  host: process.env.REDIS_HOST,
  port: 6379,
  password: process.env.REDIS_PASSWORD,
  maxRetriesPerRequest: null,
};

export const label = 'BullMQ';

export async function open() {
  const queue = new Queue(NAME, { connection });
  await queue.waitUntilReady();

  return {
    async clear() {
      await queue.obliterate({ force: true });
    },

    async enqueue(items) {
      for (let i = 0; i < items.length; i += 1000) {
        await queue.addBulk(
          items.slice(i, i + 1000).map((data) => ({
            name: 'run',
            data,
            opts: { removeOnComplete: true, removeOnFail: 1000 },
          })),
        );
      }
    },

    async pending() {
      const counts = await queue.getJobCounts('wait', 'active', 'delayed', 'prioritized', 'paused');
      return Object.values(counts).reduce((a, b) => a + b, 0);
    },

    async work(concurrency, handler) {
      const worker = new Worker(NAME, (job) => handler(job.data), {
        connection,
        concurrency,
        lockDuration: 10_000,
        stalledInterval: 5_000,
      });
      await worker.waitUntilReady();
      return () => worker.close();
    },

    async close() {
      await queue.close();
    },
  };
}
