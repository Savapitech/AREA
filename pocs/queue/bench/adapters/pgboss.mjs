import { PgBoss } from 'pg-boss';

const NAME = 'runs';

export const label = 'pg-boss';

export async function open({ notify = process.env.PGBOSS_NOTIFY !== '0' } = {}) {
  const boss = new PgBoss({
    connectionString: process.env.DATABASE_URL,
    useListenNotify: notify,
    superviseIntervalSeconds: 5,
    monitorIntervalSeconds: 5,
  });
  boss.on('error', (error) => console.error('pg-boss:', error.message));
  await boss.start();
  if (!(await boss.getQueue(NAME))) {
    await boss.createQueue(NAME, { heartbeatSeconds: 10, retryLimit: 2, notify: true });
  }

  return {
    async clear() {
      await boss.deleteAllJobs(NAME);
    },

    async enqueue(items) {
      for (let i = 0; i < items.length; i += 1000) {
        await boss.insert(NAME, items.slice(i, i + 1000).map((data) => ({ data })));
      }
    },

    async pending() {
      const { rows } = await boss.getDb().executeSql(
        `SELECT count(*)::int AS n FROM pgboss.job
         WHERE name = $1 AND state IN ('created', 'retry', 'active')`,
        [NAME],
      );
      return rows[0].n;
    },

    async work(concurrency, handler) {
      await boss.work(
        NAME,
        {
          batchSize: concurrency,
          burstWhenBatchFull: concurrency > 1,
          notifyPollingIntervalSeconds: 2,
          perJobResults: true,
        },
        (batch) =>
          Promise.all(
            batch.map((job) =>
              handler(job.data).then(
                () => ({ id: job.id, status: 'completed' }),
                (error) => ({ id: job.id, status: 'failed', output: { message: error.message } }),
              ),
            ),
          ),
      );
      return () => boss.offWork(NAME, { wait: true });
    },

    async close() {
      await boss.stop({ graceful: true });
    },
  };
}
