import { NodeRegistry } from '../nodes/node-registry.service';
import type { NodeInput, NodeOutput, NodeType } from '../nodes/node-type';
import type { NodeResult } from '../workflows/entities/node-result.entity';
import { LogicContainsCondition } from '../services/logic/logic.nodes';
import { RunExecutor } from './run-executor';

type Execute = (input: NodeInput) => Promise<NodeOutput>;

const trigger: Execute = async ({ event }) => ({
  number: event?.number,
  title: event?.title,
});
const echo: Execute = async ({ config }) => ({ text: config.text });

function nodeType(
  kind: 'action' | 'reaction',
  operation: string,
  outputKeys: string[],
  execute: jest.Mock,
): NodeType {
  return {
    service: 'test',
    operation,
    kind,
    description: operation,
    params:
      kind === 'action'
        ? []
        : [{ name: 'text', type: 'string', required: true, description: '' }],
    outputKeys,
    validate: () => [],
    execute,
  };
}

/**
 * trigger -> first -> check, then yes -> yes_end or no. The nodes and edges
 * are given out of order, as the database may return them.
 */
/** The node_results table of one run, by node id. */
function resultsTable(saved: Partial<NodeResult>[]) {
  const rows = new Map(saved.map((r) => [r.nodeId!, { ...r }]));
  const repository = {
    find: async () => [...rows.values()],
    upsert: async (row: Partial<NodeResult>) => {
      rows.set(row.nodeId!, { ...row });
    },
  };
  /** Results by node name, in the order the nodes ran. */
  const byName = () =>
    Object.fromEntries([...rows.values()].map((r) => [r.nodeId!.slice(3), r]));
  return { repository, byName };
}

function setup(title: string, saved: Partial<NodeResult>[] = []) {
  const opened = jest.fn(trigger);
  const send = jest.fn(echo);
  const registry = new NodeRegistry();
  registry.register(nodeType('action', 'opened', ['number', 'title'], opened));
  registry.register(nodeType('reaction', 'send', ['text'], send));
  registry.register(new LogicContainsCondition());

  const node = (
    name: string,
    type: string,
    operation: string,
    config: Record<string, unknown> = {},
  ) => ({
    id: `id-${name}`,
    name,
    type,
    service: type === 'condition' ? 'logic' : 'test',
    operation,
    config,
  });
  const edge = (source: string, target: string, branch: string | null) => ({
    sourceNodeId: `id-${source}`,
    targetNodeId: `id-${target}`,
    branch,
  });
  const nodes = [
    node('no', 'reaction', 'send', { text: 'no' }),
    node('yes_end', 'reaction', 'send', { text: 'after {{ yes.text }}' }),
    node('yes', 'reaction', 'send', { text: '{{ trigger.number }}' }),
    node('check', 'condition', 'contains', {
      value: '{{ trigger.title }}',
      expected: 'bug',
    }),
    node('first', 'reaction', 'send', { text: 'first' }),
    node('trigger', 'action', 'opened'),
  ];
  const edges = [
    edge('yes', 'yes_end', null),
    edge('check', 'no', 'false'),
    edge('check', 'yes', 'true'),
    edge('first', 'check', null),
    edge('trigger', 'first', null),
  ];
  const run = {
    event: { number: 88, title },
    workflow: { userId: 'u1', nodes, edges },
  };
  const results = resultsTable(saved);
  const executor = new RunExecutor(
    { findOneOrFail: async () => run } as never,
    results.repository as never,
    registry,
  );
  const sent = () => send.mock.calls.map(([input]) => input.config.text);
  return { executor, opened, send, sent, nodes, results: results.byName };
}

describe('RunExecutor', () => {
  it('executes the nodes in order and follows the true branch', async () => {
    const { executor, sent } = setup('[BUG] Login is broken');
    await executor.execute('r1');
    // The number of the issue reaches the text parameter as a text.
    expect(sent()).toEqual(['first', '88', 'after 88']);
  });

  it('follows the false branch', async () => {
    const { executor, sent } = setup('Add a dark mode');
    await executor.execute('r1');
    expect(sent()).toEqual(['first', 'no']);
  });

  it('gives the event to the Action only, and the user to every node', async () => {
    const { executor, opened, send } = setup('bug');
    await executor.execute('r1');
    expect(opened).toHaveBeenCalledWith({
      config: {},
      event: { number: 88, title: 'bug' },
      userId: 'u1',
    });
    expect(send).toHaveBeenCalledWith({
      config: { text: 'first' },
      event: undefined,
      userId: 'u1',
    });
  });

  it('stops at the first node that fails and names it', async () => {
    const { executor, send, sent } = setup('bug');
    send.mockImplementationOnce(echo).mockRejectedValueOnce(new Error('401'));
    await expect(executor.execute('r1')).rejects.toThrow('node yes: 401');
    expect(sent()).toEqual(['first', '88']);
  });

  it('fails on an operation that no longer exists', async () => {
    const { executor, nodes, send } = setup('bug');
    nodes.find((n) => n.name === 'first')!.operation = 'gone';
    await expect(executor.execute('r1')).rejects.toThrow(
      'node first: unknown operation test.gone',
    );
    expect(send).not.toHaveBeenCalled();
  });

  it('records what each node received and returned', async () => {
    const { executor, results } = setup('Add a dark mode');
    await executor.execute('r1');

    // Nothing for the nodes of the branch not taken.
    expect(Object.keys(results())).toEqual(['trigger', 'first', 'check', 'no']);
    expect(results().check).toEqual({
      runId: 'r1',
      nodeId: 'id-check',
      status: 'succeeded',
      input: { value: 'Add a dark mode', expected: 'bug' },
      output: { result: false },
      error: null,
      startedAt: expect.any(Date),
      finishedAt: expect.any(Date),
    });
  });

  it('records the error of the node that failed', async () => {
    const { executor, send, results } = setup('bug');
    send.mockImplementationOnce(echo).mockRejectedValueOnce(new Error('401'));
    await expect(executor.execute('r1')).rejects.toThrow();

    expect(results().yes).toMatchObject({
      status: 'failed',
      input: { text: '88' },
      output: null,
      error: '401',
      finishedAt: expect.any(Date),
    });
    expect(results().yes_end).toBeUndefined();
  });

  it('records the key paths that had no value', async () => {
    const { executor, nodes, send, results } = setup('bug');
    nodes.find((n) => n.name === 'first')!.config = {
      text: '{{ trigger.author }}',
    };
    await expect(executor.execute('r1')).rejects.toThrow('trigger.author');

    expect(send).not.toHaveBeenCalled();
    expect(results().first).toMatchObject({
      status: 'failed',
      input: null,
      error: 'No value for key path(s): trigger.author',
    });
  });

  it('goes on where a dead runner stopped', async () => {
    const done = { status: 'succeeded' as const, runId: 'r1' };
    const { executor, opened, sent, results } = setup('not read', [
      { ...done, nodeId: 'id-trigger', output: { number: 7, title: 'bug' } },
      { ...done, nodeId: 'id-first', output: { text: 'first' } },
      { ...done, nodeId: 'id-check', output: { result: true } },
      { status: 'running', runId: 'r1', nodeId: 'id-yes', input: {} },
    ]);
    await executor.execute('r1');

    // The node that was running is executed again, with the saved outputs.
    expect(opened).not.toHaveBeenCalled();
    expect(sent()).toEqual(['7', 'after 7']);
    expect(results().yes).toMatchObject({
      status: 'succeeded',
      input: { text: '7' },
    });
  });

  it('does not execute again a node that failed', async () => {
    const { executor, opened, send } = setup('bug', [
      { status: 'failed', runId: 'r1', nodeId: 'id-trigger', error: 'boom' },
    ]);
    await expect(executor.execute('r1')).rejects.toThrow('node trigger: boom');
    expect(opened).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });
});
