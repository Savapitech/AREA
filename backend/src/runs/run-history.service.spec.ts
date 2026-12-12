import { RunHistoryService } from './run-history.service';

const started = new Date('2026-12-12T10:00:00Z');
const run = {
  id: 'r1',
  status: 'failed',
  event: { title: 'bug' },
  createdAt: started,
  startedAt: started,
  finishedAt: started,
  workflowId: 'w1',
  nodeResults: [
    {
      runId: 'r1',
      nodeId: 'n1',
      status: 'failed',
      input: { text: 'hi' },
      output: null,
      error: '401',
      startedAt: started,
      finishedAt: started,
      node: {
        name: 'notify',
        type: 'reaction',
        service: 'discord',
        operation: 'send_message',
      },
    },
  ],
};

function setup({ owned = true } = {}) {
  const runs = { findOne: jest.fn().mockResolvedValue(run) };
  const workflows = { exists: jest.fn().mockResolvedValue(owned) };
  const service = new RunHistoryService(runs as never, workflows as never);
  return { service, runs, workflows };
}

describe('RunHistoryService', () => {
  it('answers a workflow of another user like a missing one', async () => {
    const { service, workflows } = setup({ owned: false });
    await expect(service.list('u2', 'w1', {})).rejects.toThrow(
      'Workflow not found',
    );
    expect(workflows.exists).toHaveBeenCalledWith({
      where: { id: 'w1', userId: 'u2' },
    });
  });

  it('shows a run with what each node received and returned', async () => {
    const { service, runs } = setup();
    expect(await service.detail('u1', 'w1', 'r1')).toEqual({
      id: 'r1',
      status: 'failed',
      createdAt: started,
      startedAt: started,
      finishedAt: started,
      event: { title: 'bug' },
      nodes: [
        {
          nodeId: 'n1',
          name: 'notify',
          type: 'reaction',
          service: 'discord',
          operation: 'send_message',
          status: 'failed',
          input: { text: 'hi' },
          output: null,
          error: '401',
          startedAt: started,
          finishedAt: started,
        },
      ],
    });
    // The run must belong to this workflow, and the workflow to the user.
    expect(runs.findOne).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'r1', workflowId: 'w1', workflow: { userId: 'u1' } },
      }),
    );
  });

  it('answers 404 for a run it cannot show', async () => {
    const { service, runs } = setup();
    runs.findOne.mockResolvedValue(null);
    await expect(service.detail('u1', 'w1', 'r9')).rejects.toThrow(
      'Run not found',
    );
  });
});
