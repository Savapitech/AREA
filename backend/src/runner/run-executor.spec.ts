import { NodeRegistry } from '../nodes/node-registry.service';
import type { NodeInput, NodeOutput, NodeType } from '../nodes/node-type';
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
function setup(title: string) {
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
  const executor = new RunExecutor(
    { findOneOrFail: async () => run } as never,
    registry,
  );
  const sent = () => send.mock.calls.map(([input]) => input.config.text);
  return { executor, opened, send, sent, nodes };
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
});
