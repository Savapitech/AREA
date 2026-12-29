import type { NodeRegistry } from '../nodes/node-registry.service';
import type { NodeType, PolledEvent } from '../nodes/node-type';
import type { RunsService } from '../runs/runs.service';
import type { Node } from '../workflows/entities/node.entity';
import type { Workflow } from '../workflows/entities/workflow.entity';
import type { PollingStateService } from './polling-state.service';
import { PollingService } from './polling.service';
import { OAuthReconnectRequiredException } from '../oauth/exceptions/oauth-reconnect-required.exception';

function makeWorkflow(): Workflow {
  return {
    id: 'wf-1',
    userId: 'user-1',
    name: 'GitHub -> Notify',
    enabled: true,
  } as unknown as Workflow;
}

function makeActionNode(): Node {
  return {
    id: 'node-1',
    workflowId: 'wf-1',
    name: 'trigger',
    type: 'action',
    service: 'github',
    operation: 'issue_opened',
    config: { owner: 'octocat', repo: 'hello-world' },
    position: 0,
  } as unknown as Node;
}

describe('PollingService', () => {
  let nodeRegistry: { get: jest.Mock };
  let pollingState: { filterUnseen: jest.Mock; markSeen: jest.Mock };
  let runs: { enqueue: jest.Mock };
  let service: PollingService;

  beforeEach(() => {
    nodeRegistry = { get: jest.fn() };
    pollingState = {
      filterUnseen: jest.fn(),
      markSeen: jest.fn().mockResolvedValue(undefined),
    };
    runs = { enqueue: jest.fn().mockResolvedValue({ id: 'run-1' }) };

    service = new PollingService(
      nodeRegistry as unknown as NodeRegistry,
      pollingState as unknown as PollingStateService,
      runs as unknown as RunsService,
    );
  });

  it('returns 0 when node type is unknown', async () => {
    nodeRegistry.get.mockReturnValue(undefined);

    const count = await service.pollNode(makeWorkflow(), makeActionNode());

    expect(count).toBe(0);
    expect(pollingState.filterUnseen).not.toHaveBeenCalled();
    expect(runs.enqueue).not.toHaveBeenCalled();
  });

  it('returns 0 when node type does not implement poll()', async () => {
    nodeRegistry.get.mockReturnValue({
      service: 'github',
      operation: 'issue_opened',
      kind: 'action',
    } as NodeType);

    const count = await service.pollNode(makeWorkflow(), makeActionNode());

    expect(count).toBe(0);
    expect(pollingState.filterUnseen).not.toHaveBeenCalled();
    expect(runs.enqueue).not.toHaveBeenCalled();
  });

  it('updates lastPolledAt and enqueues nothing when there are no unseen events', async () => {
    const poll = jest.fn().mockResolvedValue([{ id: 'ev-1', payload: {} }]);
    nodeRegistry.get.mockReturnValue({ poll } as unknown as NodeType);
    pollingState.filterUnseen.mockResolvedValue([]);

    const now = new Date('2026-12-10T18:00:00Z');
    const count = await service.pollNode(makeWorkflow(), makeActionNode(), now);

    expect(count).toBe(0);
    expect(poll).toHaveBeenCalledWith({
      config: { owner: 'octocat', repo: 'hello-world' },
      userId: 'user-1',
    });
    expect(runs.enqueue).not.toHaveBeenCalled();
    expect(pollingState.markSeen).toHaveBeenCalledWith('node-1', [], now, undefined);
  });

  it('enqueues a run for each unseen event and marks them seen', async () => {
    const events: PolledEvent[] = [
      { id: 'issue:1', payload: { number: 1, title: 'Bug' } },
      { id: 'issue:2', payload: { number: 2, title: 'Feat' } },
    ];
    nodeRegistry.get.mockReturnValue({
      poll: jest.fn().mockResolvedValue(events),
    } as unknown as NodeType);
    pollingState.filterUnseen.mockResolvedValue(events);

    const now = new Date('2026-12-10T18:01:00Z');
    const count = await service.pollNode(makeWorkflow(), makeActionNode(), now);

    expect(count).toBe(2);
    expect(runs.enqueue).toHaveBeenNthCalledWith(1, 'wf-1', {
      number: 1,
      title: 'Bug',
    });
    expect(runs.enqueue).toHaveBeenNthCalledWith(2, 'wf-1', {
      number: 2,
      title: 'Feat',
    });
    expect(pollingState.markSeen).toHaveBeenCalledWith(
      'node-1',
      ['issue:1', 'issue:2'],
      now,
      undefined,
    );
  });

  it('only marks events as seen when enqueue succeeds', async () => {
    const events: PolledEvent[] = [
      { id: 'issue:1', payload: { number: 1 } },
      { id: 'issue:2', payload: { number: 2 } },
    ];
    nodeRegistry.get.mockReturnValue({
      poll: jest.fn().mockResolvedValue(events),
    } as unknown as NodeType);
    pollingState.filterUnseen.mockResolvedValue(events);

    runs.enqueue
      .mockRejectedValueOnce(new Error('DB temporarily unavailable'))
      .mockResolvedValueOnce({ id: 'run-2' });

    const now = new Date('2026-12-10T18:02:00Z');
    const count = await service.pollNode(makeWorkflow(), makeActionNode(), now);

    expect(count).toBe(1);
    expect(pollingState.markSeen).toHaveBeenCalledWith(
      'node-1',
      ['issue:2'],
      now,
      undefined,
    );
  });

  it('skips a node whose connection must be made again, without an error', async () => {
    nodeRegistry.get.mockReturnValue({
      service: 'todoist',
      operation: 'task_created',
      kind: 'action',
      poll: jest.fn().mockRejectedValue(new OAuthReconnectRequiredException()),
    } as unknown as NodeType);

    await expect(
      service.pollNode(makeWorkflow(), makeActionNode()),
    ).resolves.toBe(0);

    expect(pollingState.filterUnseen).not.toHaveBeenCalled();
    expect(runs.enqueue).not.toHaveBeenCalled();
  });

  it('still reports the other errors of a node', async () => {
    nodeRegistry.get.mockReturnValue({
      service: 'github',
      operation: 'issue_opened',
      kind: 'action',
      poll: jest.fn().mockRejectedValue(new Error('boom')),
    } as unknown as NodeType);

    await expect(
      service.pollNode(makeWorkflow(), makeActionNode()),
    ).rejects.toThrow('boom');
  });
});
