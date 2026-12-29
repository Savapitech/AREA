import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { config } from 'dotenv';
import { Client } from 'pg';
import { DataSource } from 'typeorm';
import { AddImmutableRuns1797500000000 } from './migrations/AddImmutableRuns1797500000000';

config({ quiet: true });

/**
 * These tests need a PostgreSQL server: they run when `DB_HOST` is set, as in
 * `backend/.env`, and are skipped otherwise. Each run creates a database of
 * its own, builds the schema in it, and drops it at the end.
 */
const describeWithDatabase = process.env.DB_HOST ? describe : describe.skip;

describeWithDatabase('Finished runs', () => {
  const databaseName = `area_test_${randomBytes(6).toString('hex')}`;
  const connection = {
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
  };
  let dataSource: DataSource;

  const withAdmin = async (query: string) => {
    const admin = new Client({ ...connection, database: process.env.DB_NAME });
    await admin.connect();
    await admin.query(query);
    await admin.end();
  };

  beforeAll(async () => {
    await withAdmin(`CREATE DATABASE "${databaseName}"`);
    dataSource = new DataSource({
      type: 'postgres',
      host: connection.host,
      port: connection.port,
      username: connection.user,
      password: connection.password,
      database: databaseName,
      entities: [join(__dirname, '../**/*.entity.ts')],
      synchronize: true,
    });
    await dataSource.initialize();
    await new AddImmutableRuns1797500000000().up(
      dataSource.createQueryRunner(),
    );
  });

  afterAll(async () => {
    await dataSource.destroy();
    await withAdmin(`DROP DATABASE "${databaseName}"`);
  });

  /** A user with a workflow, and a run with the result of a node. */
  async function seed(status: string) {
    const [{ userId }] = await dataSource.query(
      `INSERT INTO users (email) VALUES (gen_random_uuid() || '@test.fr')
       RETURNING id AS "userId"`,
    );
    const [{ workflowId }] = await dataSource.query(
      `INSERT INTO workflows (user_id, name) VALUES ($1, 'w')
       RETURNING id AS "workflowId"`,
      [userId],
    );
    const [{ nodeId }] = await dataSource.query(
      `INSERT INTO nodes (workflow_id, type, service, operation, name)
       VALUES ($1, 'action', 'todoist', 'task_created', 'n')
       RETURNING id AS "nodeId"`,
      [workflowId],
    );
    const [{ runId }] = await dataSource.query(
      `INSERT INTO runs (workflow_id, status) VALUES ($1, 'running')
       RETURNING id AS "runId"`,
      [workflowId],
    );
    await dataSource.query(
      `INSERT INTO node_results (run_id, node_id, status)
       VALUES ($1, $2, 'running')`,
      [runId, nodeId],
    );
    await dataSource.query(`UPDATE runs SET status = $2 WHERE id = $1`, [
      runId,
      status,
    ]);
    return { userId, workflowId, runId } as Record<string, string>;
  }

  const count = async (table: string, runId: string): Promise<number> => {
    const column = table === 'runs' ? 'id' : 'run_id';
    const [{ total }] = await dataSource.query(
      `SELECT count(*)::int AS total FROM ${table} WHERE ${column} = $1`,
      [runId],
    );
    return total;
  };

  const refused = expect.objectContaining({
    message: expect.stringMatching(/is finished/),
    driverError: expect.objectContaining({ code: '23001' }),
  });

  it('lets the runner move a run to running, then to finished', async () => {
    const { runId } = await seed('queued');

    for (const status of ['running', 'succeeded']) {
      await dataSource.query(`UPDATE runs SET status = $2 WHERE id = $1`, [
        runId,
        status,
      ]);
    }

    expect(await count('runs', runId)).toBe(1);
  });

  it('lets the runner write the results of a run that runs', async () => {
    const { runId } = await seed('running');

    await dataSource.query(
      `UPDATE node_results SET status = 'succeeded' WHERE run_id = $1`,
      [runId],
    );
    await dataSource.query(`DELETE FROM node_results WHERE run_id = $1`, [
      runId,
    ]);

    expect(await count('node_results', runId)).toBe(0);
  });

  describe.each(['succeeded', 'failed'])('a run that %s', (status) => {
    it('cannot be changed', async () => {
      const { runId } = await seed(status);

      await expect(
        dataSource.query(`UPDATE runs SET status = 'running' WHERE id = $1`, [
          runId,
        ]),
      ).rejects.toEqual(refused);
    });

    it('cannot be deleted', async () => {
      const { runId } = await seed(status);

      await expect(
        dataSource.query(`DELETE FROM runs WHERE id = $1`, [runId]),
      ).rejects.toEqual(refused);
      expect(await count('runs', runId)).toBe(1);
    });

    it('keeps the results of its nodes', async () => {
      const { runId } = await seed(status);

      await expect(
        dataSource.query(
          `UPDATE node_results SET status = 'failed' WHERE run_id = $1`,
          [runId],
        ),
      ).rejects.toEqual(refused);
      await expect(
        dataSource.query(`DELETE FROM node_results WHERE run_id = $1`, [runId]),
      ).rejects.toEqual(refused);
      expect(await count('node_results', runId)).toBe(1);
    });
  });

  describe('when what owns the runs is deleted', () => {
    it('deletes the runs and their results with the workflow', async () => {
      const { runId, workflowId } = await seed('succeeded');

      await dataSource.query(`DELETE FROM workflows WHERE id = $1`, [
        workflowId,
      ]);

      expect(await count('runs', runId)).toBe(0);
      expect(await count('node_results', runId)).toBe(0);
    });

    it('deletes the runs and their results with the account', async () => {
      const { runId, userId } = await seed('failed');

      await dataSource.query(`DELETE FROM users WHERE id = $1`, [userId]);

      expect(await count('runs', runId)).toBe(0);
      expect(await count('node_results', runId)).toBe(0);
    });
  });
});
