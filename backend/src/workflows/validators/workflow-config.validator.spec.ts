import { BadRequestException } from '@nestjs/common';
import { NodeRegistry } from '../../nodes/node-registry.service';
import { checkParams, type NodeType } from '../../nodes/node-type';
import {
  DebugEchoReaction,
  DebugManualAction,
} from '../../services/debug/debug.nodes';
import { LogicContainsCondition } from '../../services/logic/logic.nodes';
import { WorkflowConfigValidator } from './workflow-config.validator';
import type { KeyPathNode } from './workflow-key-path.validator';

/** A REAction with a number parameter, as add_reaction has. */
const numberReaction: NodeType = {
  service: 'test',
  operation: 'count',
  kind: 'reaction',
  description: 'Uses a number.',
  params: [{ name: 'number', type: 'number', required: true, description: '' }],
  outputKeys: [],
  validate(config) {
    return checkParams(this.params, config);
  },
  execute: async () => ({}),
};

/**
 * Tests that the parameters of every node are checked against its node type
 * before a workflow is saved or enabled.
 */
describe('WorkflowConfigValidator', () => {
  let validator: WorkflowConfigValidator;

  beforeEach(() => {
    const registry = new NodeRegistry();

    registry.register(new DebugManualAction());
    registry.register(new DebugEchoReaction());
    registry.register(new LogicContainsCondition());
    registry.register(numberReaction);
    validator = new WorkflowConfigValidator(registry);
  });

  function node(
    id: string,
    type: KeyPathNode['type'],
    service: string,
    operation: string,
    config: Record<string, unknown>,
  ): KeyPathNode {
    return { id, name: id, type, service, operation, config };
  }

  const trigger = node('trigger', 'action', 'debug', 'manual', {});

  /** The messages of the error thrown by the validator. */
  function errorsOf(nodes: KeyPathNode[]): string[] {
    try {
      validator.validate({ nodes });
    } catch (error) {
      if (error instanceof BadRequestException) {
        return (error.getResponse() as { message: string[] }).message;
      }
      throw error;
    }
    throw new Error('Expected a BadRequestException');
  }

  it('accepts nodes whose parameters are complete', () => {
    const nodes = [
      trigger,
      node('echo', 'reaction', 'debug', 'echo', { text: 'Hello' }),
      node('check', 'condition', 'logic', 'contains', {
        value: '{{ trigger.message }}',
        expected: 'bug',
      }),
    ];

    expect(() => validator.validate({ nodes })).not.toThrow();
  });

  it('accepts an optional parameter left empty', () => {
    expect(() => validator.validate({ nodes: [trigger] })).not.toThrow();
  });

  it('rejects a missing required parameter', () => {
    const nodes = [trigger, node('echo', 'reaction', 'debug', 'echo', {})];

    expect(errorsOf(nodes)).toEqual(['Node echo: text is required']);
  });

  it('rejects an empty required parameter', () => {
    const nodes = [
      trigger,
      node('echo', 'reaction', 'debug', 'echo', { text: '' }),
    ];

    expect(errorsOf(nodes)).toEqual(['Node echo: text is required']);
  });

  it('rejects a parameter of the wrong type', () => {
    const nodes = [
      trigger,
      node('echo', 'reaction', 'debug', 'echo', { text: 42 }),
      node('count', 'reaction', 'test', 'count', { number: 'seven' }),
    ];

    expect(errorsOf(nodes)).toEqual([
      'Node echo: text must be a string',
      'Node count: number must be a number',
    ]);
  });

  it('accepts a key path in a parameter of another type', () => {
    const nodes = [
      trigger,
      node('count', 'reaction', 'test', 'count', {
        number: '{{ trigger.message }}',
      }),
    ];

    expect(() => validator.validate({ nodes })).not.toThrow();
  });

  it('rejects a parameter the operation does not have', () => {
    const nodes = [
      trigger,
      node('echo', 'reaction', 'debug', 'echo', { text: 'Hi', color: 'red' }),
    ];

    expect(errorsOf(nodes)).toEqual(['Node echo: color is not a parameter']);
  });

  it('rejects an operation that does not exist', () => {
    const nodes = [trigger, node('gone', 'reaction', 'debug', 'gone', {})];

    expect(errorsOf(nodes)).toEqual(['Node gone: unknown reaction debug.gone']);
  });

  it('rejects an operation used as the wrong kind of node', () => {
    const nodes = [
      trigger,
      node('echo', 'condition', 'debug', 'echo', { text: 'Hi' }),
    ];

    expect(errorsOf(nodes)).toEqual([
      'Node echo: unknown condition debug.echo',
    ]);
  });

  it('applies the rules of the node type itself', () => {
    const nodes = [
      trigger,
      node('check', 'condition', 'logic', 'contains', {
        value: 'text',
        expected: '   ',
      }),
    ];

    expect(errorsOf(nodes)).toEqual(['Node check: expected must not be blank']);
  });

  it('reports the errors of every node at once', () => {
    const nodes = [
      trigger,
      node('first', 'reaction', 'debug', 'echo', {}),
      node('second', 'reaction', 'debug', 'echo', { text: 1, extra: true }),
    ];

    expect(errorsOf(nodes)).toEqual([
      'Node first: text is required',
      'Node second: text must be a string',
      'Node second: extra is not a parameter',
    ]);
  });
});
