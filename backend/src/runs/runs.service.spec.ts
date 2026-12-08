import { NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { FindOperator } from 'typeorm';
import type { Run } from '../workflows/entities/run.entity';
import { PUSH_TIMEOUT_MS, REQUEUE_AFTER_MS, RunsService } from './runs.service';

const ENABLED = 'enabled-workflow';
const DISABLED = 'disabled-workflow';

function setup() {
  const rows: Run[] = [];
  const runs = {
    create: (run: Partial<Run>) => ({ ...run }) as Run,
    save: async (run: Run) => {
      const saved = Object.assign(run, {
        id: randomUUID(),
        createdAt: new Date(),
      });
      rows.push(saved);
      return saved;
    },
    find: async ({
      where,
      take,
    }: {
      where: { status: string; createdAt: FindOperator<Date> };
      take: number;
    }) =>
      rows
        .filter(
          (r) =>
            r.status === where.status && r.createdAt < where.createdAt.value,
        )
        .slice(0, take),
  };
  const workflows = {
    findOne: async ({ where }: { where: { id: string; enabled: boolean } }) =>
      where.id === ENABLED && where.enabled ? { id: ENABLED } : null,
  };
  const jobs = new Map<string, unknown>();
  const queue = {
    down: false,
    add: jest.fn(
      async (_name: string, data: unknown, opts: { jobId: string }) => {
        if (queue.down) throw new Error('Connection is closed.');
        if (!jobs.has(opts.jobId)) jobs.set(opts.jobId, data);
      },
    ),
  };
  const service = new RunsService(
    runs as never,
    workflows as never,
    queue as never,
  );
  return { service, rows, jobs, queue };
}

describe('RunsService.enqueue', () => {
  it('records the run as queued with its event, then queues its id only', async () => {
    const { service, rows, jobs } = setup();
    const run = await service.enqueue(ENABLED, { title: 'Bug' });

    expect(rows).toEqual([
      expect.objectContaining({
        id: run.id,
        status: 'queued',
        event: { title: 'Bug' },
      }),
    ]);
    expect([...jobs]).toEqual([[run.id, { runId: run.id }]]);
  });

  it.each([
    ['an unknown workflow', 'unknown'],
    ['a disabled workflow', DISABLED],
  ])('refuses %s and records nothing', async (_, workflowId) => {
    const { service, rows, jobs } = setup();
    await expect(service.enqueue(workflowId, {})).rejects.toThrow(
      NotFoundException,
    );
    expect(rows).toHaveLength(0);
    expect(jobs.size).toBe(0);
  });

  it('keeps the run when the queue is down, and the catch-up queues it later', async () => {
    const { service, rows, jobs, queue } = setup();
    queue.down = true;
    const run = await service.enqueue(ENABLED, {});
    expect(rows).toHaveLength(1);
    expect(jobs.size).toBe(0);

    queue.down = false;
    const later = new Date(Date.now() + REQUEUE_AFTER_MS + 1000);
    expect(await service.requeueStale(later)).toBe(1);
    expect([...jobs.keys()]).toEqual([run.id]);
  });

  it('does not wait for a Redis that does not answer', async () => {
    jest.useFakeTimers();
    try {
      const { service, rows, queue } = setup();
      queue.add.mockImplementationOnce(() => new Promise(() => undefined));
      const pending = service.enqueue(ENABLED, {});
      await jest.advanceTimersByTimeAsync(PUSH_TIMEOUT_MS);
      await expect(pending).resolves.toMatchObject({ status: 'queued' });
      expect(rows).toHaveLength(1);
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('RunsService.requeueStale', () => {
  it('leaves recent runs alone', async () => {
    const { service } = setup();
    await service.enqueue(ENABLED, {});
    expect(await service.requeueStale()).toBe(0);
  });

  it('never queues a run twice', async () => {
    const { service, jobs, queue } = setup();
    const run = await service.enqueue(ENABLED, {});
    const later = new Date(Date.now() + REQUEUE_AFTER_MS + 1000);
    await service.requeueStale(later);
    await service.requeueStale(later);

    expect(queue.add).toHaveBeenCalledTimes(3);
    expect([...jobs.keys()]).toEqual([run.id]);
  });

  it('skips runs that a runner already took', async () => {
    const { service, rows, queue } = setup();
    await service.enqueue(ENABLED, {});
    rows[0].status = 'running';
    queue.add.mockClear();
    await service.requeueStale(new Date(Date.now() + REQUEUE_AFTER_MS + 1000));
    expect(queue.add).not.toHaveBeenCalled();
  });
});
