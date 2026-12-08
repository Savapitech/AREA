import { BadRequestException } from '@nestjs/common';
import { NodeRegistry } from '../../nodes/node-registry.service';
import {
  DebugManualAction,
  DebugEchoReaction,
} from '../../services/debug/debug.nodes';
import { WorkflowKeyPathValidator } from './workflow-key-path.validator';
import type { KeyPathGraph } from './workflow-key-path.validator';

/**
 * Tests named key paths against declared workflow outputs.
 */
describe('WorkflowKeyPathValidator', () => {
  let registry: NodeRegistry;
  let validator: WorkflowKeyPathValidator;

  beforeEach(() => {
    registry = new NodeRegistry();

    registry.register(new DebugManualAction());
    registry.register(new DebugEchoReaction());

    validator = new WorkflowKeyPathValidator(registry);
  });

  /**
   * Creates a workflow containing two instances of the same reaction.
   */
  function createGraph(): KeyPathGraph {
    return {
      nodes: [
        {
          id: 'id-1',
          name: 'start',
          type: 'action',
          service: 'debug',
          operation: 'manual',
          config: {
            message: 'Hello AREA',
          },
        },
        {
          id: 'id-2',
          name: 'first_echo',
          type: 'reaction',
          service: 'debug',
          operation: 'echo',
          config: {
            text: '{{ start.message }}',
          },
        },
        {
          id: 'id-3',
          name: 'second_echo',
          type: 'reaction',
          service: 'debug',
          operation: 'echo',
          config: {
            text: '{{ first_echo.text }}',
          },
        },
      ],
      edges: [
        {
          sourceNodeId: 'id-1',
          targetNodeId: 'id-2',
        },
        {
          sourceNodeId: 'id-2',
          targetNodeId: 'id-3',
        },
      ],
    };
  }

  /**
   * Creates a workflow containing two separate condition branches.
   */
  function createBranchedGraph(): KeyPathGraph {
    const graph = createGraph();

    graph.nodes.push({
      id: 'id-4',
      name: 'check',
      type: 'condition',
      service: 'debug',
      operation: 'condition',
      config: {},
    });

    graph.nodes[2].config = {
      text: '{{ start.message }}',
    };

    graph.edges = [
      {
        sourceNodeId: 'id-1',
        targetNodeId: 'id-4',
      },
      {
        sourceNodeId: 'id-4',
        targetNodeId: 'id-2',
        branch: 'true',
      },
      {
        sourceNodeId: 'id-4',
        targetNodeId: 'id-3',
        branch: 'false',
      },
    ];

    return graph;
  }

  it('accepts valid references to named nodes', () => {
    expect(() => validator.validate(createGraph())).not.toThrow();
  });

  it('accepts multiple instances of the same operation', () => {
    const graph = createGraph();

    expect(graph.nodes[1].operation).toBe(graph.nodes[2].operation);

    expect(() => validator.validate(graph)).not.toThrow();
  });

  it('rejects duplicate node names', () => {
    const graph = createGraph();

    graph.nodes[2].name = 'first_echo';

    expect(() => validator.validate(graph)).toThrow(
      'Duplicate node name: first_echo',
    );
  });

  it('rejects invalid node names', () => {
    const graph = createGraph();

    graph.nodes[0].name = 'Invalid.Name';

    expect(() => validator.validate(graph)).toThrow(
      'Invalid node name',
    );
  });

  it('rejects empty node names', () => {
    const graph = createGraph();

    graph.nodes[0].name = '';

    expect(() => validator.validate(graph)).toThrow(
      'Invalid node name',
    );
  });

  it('accepts references to non-direct ancestors', () => {
    const graph = createGraph();

    graph.nodes[2].config = {
      text: '{{ start.message }}',
    };

    expect(() => validator.validate(graph)).not.toThrow();
  });

  it('accepts multiple references within a string', () => {
    const graph = createGraph();

    graph.nodes[2].config = {
      text: '{{ start.message }} - {{ start.firedAt }} - {{ first_echo.text }}',
    };

    expect(() => validator.validate(graph)).not.toThrow();
  });

  it('accepts plain text without key paths', () => {
    const graph = createGraph();

    graph.nodes[1].config = {
      text: 'Hello world',
    };

    expect(() => validator.validate(graph)).not.toThrow();
  });

  it('rejects unknown output keys', () => {
    const graph = createGraph();

    graph.nodes[1].config = {
      text: '{{ start.unknown }}',
    };

    expect(() => validator.validate(graph)).toThrow(
      'Unknown output key "unknown" on node "start"',
    );
  });

  it('rejects unknown node names', () => {
    const graph = createGraph();

    graph.nodes[1].config = {
      text: '{{ unknown.message }}',
    };

    expect(() => validator.validate(graph)).toThrow(
      'Key path references an unknown node: unknown',
    );
  });

  it('rejects references to future nodes', () => {
    const graph = createGraph();

    graph.nodes[1].config = {
      text: '{{ second_echo.text }}',
    };

    expect(() => validator.validate(graph)).toThrow(
      'Node "second_echo" is not accessible from node "first_echo"',
    );
  });

  it('rejects self-references', () => {
    const graph = createGraph();

    graph.nodes[1].config = {
      text: '{{ first_echo.text }}',
    };

    expect(() => validator.validate(graph)).toThrow(
      'Node "first_echo" is not accessible from node "first_echo"',
    );
  });

  it('rejects references using node IDs instead of names', () => {
    const graph = createGraph();

    graph.nodes[1].config = {
      text: '{{ id-1.message }}',
    };

    expect(() => validator.validate(graph)).toThrow(
      BadRequestException,
    );
  });

  it('rejects unknown source operations', () => {
    const graph = createGraph();

    graph.nodes[0].operation = 'unknown';

    expect(() => validator.validate(graph)).toThrow(
      'Unknown node operation: debug.unknown',
    );
  });

  it('rejects a source node with an incorrect kind', () => {
    const graph = createGraph();

    graph.nodes[0].type = 'reaction';

    expect(() => validator.validate(graph)).toThrow(
      'Invalid node kind for debug.manual',
    );
  });

  it('rejects malformed key paths', () => {
    const graph = createGraph();

    graph.nodes[1].config = {
      text: '{{ start }}',
    };

    expect(() => validator.validate(graph)).toThrow(
      BadRequestException,
    );
  });

  it('rejects unclosed key paths', () => {
    const graph = createGraph();

    graph.nodes[1].config = {
      text: '{{ start.message',
    };

    expect(() => validator.validate(graph)).toThrow(
      'Unclosed key path',
    );
  });

  it('accepts valid references inside nested configuration values', () => {
    const graph = createGraph();

    graph.nodes[1].config = {
      nested: {
        values: [
          '{{ start.message }}',
          '{{ start.firedAt }}',
        ],
      },
    };

    expect(() => validator.validate(graph)).not.toThrow();
  });

  it('rejects invalid references inside nested configuration values', () => {
    const graph = createGraph();

    graph.nodes[1].config = {
      nested: {
        values: [
          '{{ start.message }}',
          '{{ start.unknown }}',
        ],
      },
    };

    expect(() => validator.validate(graph)).toThrow(
      'Unknown output key "unknown" on node "start"',
    );
  });

  it('rejects references to nodes from another condition branch', () => {
    const graph = createBranchedGraph();

    graph.nodes[2].config = {
      text: '{{ first_echo.text }}',
    };

    expect(() => validator.validate(graph)).toThrow(
      'Node "first_echo" is not accessible from node "second_echo"',
    );
  });

  it('accepts references to a common ancestor before a condition', () => {
    const graph = createBranchedGraph();

    expect(() => validator.validate(graph)).not.toThrow();
  });
});
