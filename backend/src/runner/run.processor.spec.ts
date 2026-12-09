import type { Job } from 'bullmq';
import type { FindOperator } from 'typeorm';
import type { RunJob } from '../queue/runs-queue';
import type { Run, RunStatus } from '../workflows/entities/run.entity';
import { RunProcessor } from './run.processor';

function setup(rows: Partial<Run>[]) {
  const runs = {
    update: jest.fn(
      async (
        where: { id: string; status?: FindOperator<RunStatus[]> },
        values: Partial<Run>,
      ) => {
        const matched = rows.filter(
          (r) =>
            r.id === where.id &&
            (!where.status || where.status.value.includes(r.status!)),
        );
        for (const r of matched) Object.assign(r, values);
        return { affected: matched.length };
      },
    ),
  };
  const processor = new RunProcessor(runs as never, {} as never);
  const process = (runId: string) =>
    processor.process({ data: { runId } } as Job<RunJob>);
  return { process, runs };
}

describe('RunProcessor', () => {
  it('takes a queued run and records when it started and finished', async () => {
    const run: Partial<Run> = { id: 'r1', status: 'queued', startedAt: null };
    const { process } = setup([run]);

    await process('r1');

    expect(run.status).toBe('succeeded');
    expect(run.startedAt).toBeInstanceOf(Date);
    expect(run.finishedAt).toBeInstanceOf(Date);
  });

  it('takes back a run left running by a runner that died', async () => {
    const run: Partial<Run> = { id: 'r1', status: 'running' };
    const { process } = setup([run]);

    await process('r1');

    expect(run.status).toBe('succeeded');
  });

  it.each<RunStatus>(['succeeded', 'failed'])(
    'never executes a %s run again',
    async (status) => {
      const finishedAt = new Date(0);
      const run: Partial<Run> = { id: 'r1', status, finishedAt };
      const { process, runs } = setup([run]);

      await process('r1');

      expect(run).toEqual({ id: 'r1', status, finishedAt });
      expect(runs.update).toHaveBeenCalledTimes(1);
    },
  );

  it('skips the run of a deleted workflow', async () => {
    const { process, runs } = setup([]);
    await expect(process('gone')).resolves.toBeUndefined();
    expect(runs.update).toHaveBeenCalledTimes(1);
  });
});
