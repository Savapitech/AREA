import type { ConfigService } from '@nestjs/config';
import type { DataSource, Repository } from 'typeorm';
import type { Node } from '../workflows/entities/node.entity';
import type { Workflow } from '../workflows/entities/workflow.entity';
import {
  DEFAULT_POLL_INTERVAL_MS,
  POLLING_ADVISORY_LOCK_KEY,
  PollingSchedulerService,
} from './polling-scheduler.service';
import type { PollingService } from './polling.service';

function makeNode(overrides: Partial<Node> = {}): Node {
  return {
    id: 'node-1',
    workflowId: 'wf-1',
    name: 'trigger',
    type: 'action',
    service: 'github',
    operation: 'issue_opened',
    config: {},
    position: 0,
    ...overrides,
  } as Node;
}

function makeWorkflow(id: string, nodes: Node[], enabled = true): Workflow {
  return {
    id,
    userId: 'user-1',
    name: `Workflow ${id}`,
    enabled,
    nodes,
  } as Workflow;
}

describe('PollingSchedulerService', () => {
  let workflowsRepo: { find: jest.Mock };
  let configService: { get: jest.Mock };
  let pollingService: { pollNode: jest.Mock };
  let service: PollingSchedulerService;

  beforeEach(() => {
    workflowsRepo = { find: jest.fn().mockResolvedValue([]) };
    configService = { get: jest.fn().mockReturnValue(undefined) };
    pollingService = { pollNode: jest.fn().mockResolvedValue(0) };

    service = new PollingSchedulerService(
      workflowsRepo as unknown as Repository<Workflow>,
      configService as unknown as ConfigService,
      pollingService as unknown as PollingService,
    );
  });

  afterEach(() => {
    service.onApplicationShutdown();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('polls only action nodes from enabled workflows', async () => {
    const actionNode = makeNode({ id: 'action-1', type: 'action' });
    const reactionNode = makeNode({ id: 'reaction-1', type: 'reaction' });
    const workflow = makeWorkflow('wf-1', [actionNode, reactionNode]);
    workflowsRepo.find.mockResolvedValue([workflow]);

    const count = await service.tick();

    expect(workflowsRepo.find).toHaveBeenCalledWith({
      where: { enabled: true },
      relations: { nodes: true },
    });
    expect(count).toBe(1);
    expect(pollingService.pollNode).toHaveBeenCalledTimes(1);
    expect(pollingService.pollNode).toHaveBeenCalledWith(workflow, actionNode);
  });

  it('skips an action node if a previous poll is still in flight', async () => {
    const actionNode = makeNode({ id: 'action-1', type: 'action' });
    const workflow = makeWorkflow('wf-1', [actionNode]);
    workflowsRepo.find.mockResolvedValue([workflow]);

    let resolveFirst!: (value: number) => void;
    pollingService.pollNode.mockImplementationOnce(
      () =>
        new Promise<number>((resolve) => {
          resolveFirst = resolve;
        }),
    );

    const firstTick = service.tick();
    await Promise.resolve();

    const secondCount = await service.tick();
    expect(secondCount).toBe(0);
    expect(pollingService.pollNode).toHaveBeenCalledTimes(1);

    resolveFirst(0);
    const firstCount = await firstTick;
    expect(firstCount).toBe(1);

    const thirdCount = await service.tick();
    expect(thirdCount).toBe(1);
    expect(pollingService.pollNode).toHaveBeenCalledTimes(2);
  });

  it('isolates errors so one failing workflow does not block others', async () => {
    const node1 = makeNode({ id: 'action-1', workflowId: 'wf-1' });
    const node2 = makeNode({ id: 'action-2', workflowId: 'wf-2' });
    const wf1 = makeWorkflow('wf-1', [node1]);
    const wf2 = makeWorkflow('wf-2', [node2]);
    workflowsRepo.find.mockResolvedValue([wf1, wf2]);

    pollingService.pollNode
      .mockRejectedValueOnce(new Error('GitHub API 500'))
      .mockResolvedValueOnce(1);

    const count = await service.tick();

    expect(count).toBe(2);
    expect(pollingService.pollNode).toHaveBeenCalledTimes(2);
    expect(pollingService.pollNode).toHaveBeenNthCalledWith(2, wf2, node2);
  });

  it('triggers tick periodically using POLL_INTERVAL_MS and stops on shutdown', () => {
    jest.useFakeTimers();
    configService.get.mockReturnValue('5000');
    const tickSpy = jest.spyOn(service, 'tick').mockResolvedValue(0);

    service.onApplicationBootstrap();

    jest.advanceTimersByTime(4999);
    expect(tickSpy).not.toHaveBeenCalled();

    jest.advanceTimersByTime(1);
    expect(tickSpy).toHaveBeenCalledTimes(1);

    jest.advanceTimersByTime(5000);
    expect(tickSpy).toHaveBeenCalledTimes(2);

    service.onApplicationShutdown();
    jest.advanceTimersByTime(20_000);
    expect(tickSpy).toHaveBeenCalledTimes(2);
  });

  it('falls back to DEFAULT_POLL_INTERVAL_MS when POLL_INTERVAL_MS is invalid', () => {
    jest.useFakeTimers();
    configService.get.mockReturnValue('-10');
    const tickSpy = jest.spyOn(service, 'tick').mockResolvedValue(0);

    service.onApplicationBootstrap();

    jest.advanceTimersByTime(DEFAULT_POLL_INTERVAL_MS - 1);
    expect(tickSpy).not.toHaveBeenCalled();

    jest.advanceTimersByTime(1);
    expect(tickSpy).toHaveBeenCalledTimes(1);
  });

  it('acquires and releases the PostgreSQL advisory lock when DataSource is present', async () => {
    const queryRunner = {
      connect: jest.fn().mockResolvedValue(undefined),
      query: jest
        .fn()
        .mockResolvedValueOnce([{ locked: true }])
        .mockResolvedValueOnce([{ pg_advisory_unlock: true }]),
      release: jest.fn().mockResolvedValue(undefined),
    };
    const dataSource = {
      createQueryRunner: jest.fn().mockReturnValue(queryRunner),
    };
    const actionNode = makeNode({ id: 'action-1', type: 'action' });
    const workflow = makeWorkflow('wf-1', [actionNode]);
    workflowsRepo.find.mockResolvedValue([workflow]);

    const lockedService = new PollingSchedulerService(
      workflowsRepo as unknown as Repository<Workflow>,
      configService as unknown as ConfigService,
      pollingService as unknown as PollingService,
      dataSource as unknown as DataSource,
    );

    const count = await lockedService.tick();

    expect(count).toBe(1);
    expect(pollingService.pollNode).toHaveBeenCalledTimes(1);
    expect(queryRunner.query).toHaveBeenNthCalledWith(
      1,
      'SELECT pg_try_advisory_lock($1) AS locked',
      [POLLING_ADVISORY_LOCK_KEY],
    );
    expect(queryRunner.query).toHaveBeenNthCalledWith(
      2,
      'SELECT pg_advisory_unlock($1)',
      [POLLING_ADVISORY_LOCK_KEY],
    );
    expect(queryRunner.release).toHaveBeenCalledTimes(1);
  });

  it('skips polling when another replica holds the advisory lock', async () => {
    const queryRunner = {
      connect: jest.fn().mockResolvedValue(undefined),
      query: jest.fn().mockResolvedValueOnce([{ locked: false }]),
      release: jest.fn().mockResolvedValue(undefined),
    };
    const dataSource = {
      createQueryRunner: jest.fn().mockReturnValue(queryRunner),
    };

    const lockedService = new PollingSchedulerService(
      workflowsRepo as unknown as Repository<Workflow>,
      configService as unknown as ConfigService,
      pollingService as unknown as PollingService,
      dataSource as unknown as DataSource,
    );

    const count = await lockedService.tick();

    expect(count).toBe(0);
    expect(workflowsRepo.find).not.toHaveBeenCalled();
    expect(pollingService.pollNode).not.toHaveBeenCalled();
    expect(lockedService.state().lastTickAt).not.toBeNull();
    expect(queryRunner.query).toHaveBeenCalledTimes(1);
    expect(queryRunner.release).toHaveBeenCalledTimes(1);
  });
});
