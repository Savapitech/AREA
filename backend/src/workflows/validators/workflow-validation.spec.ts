import { BadRequestException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { NodeRegistry } from '../../nodes/node-registry.service';
import {
  DebugManualAction,
  DebugEchoReaction,
} from '../../services/debug/debug.nodes';
import { WorkflowStructureValidator } from './workflow-structure.validator';
import {
  WorkflowKeyPathValidator,
  KeyPathGraph,
  KeyPathNode,
} from './workflow-key-path.validator';

/**
 * Tests the combined structure and key path validation of workflows.
 */
describe('Workflow Validation', () => {
  let structureValidator: WorkflowStructureValidator;
  let keyPathValidator: WorkflowKeyPathValidator;
  let registry: NodeRegistry;

  beforeEach(() => {
    registry = new NodeRegistry();

    registry.register(new DebugManualAction());
    registry.register(new DebugEchoReaction());

    structureValidator = new WorkflowStructureValidator();
    keyPathValidator = new WorkflowKeyPathValidator(registry);
  });

  /**
   * Validates both the workflow structure and its key paths.
   *
   * @param graph - Workflow graph to validate.
   */
  function validate(graph: KeyPathGraph): void {
    structureValidator.validate(graph);
    keyPathValidator.validate(graph);
  }

  /**
   * Creates a named workflow node.
   */
  function createNode(
    name: string,
    type: 'action' | 'condition' | 'reaction',
    operation: string,
    config: Record<string, unknown> = {},
  ): KeyPathNode {
    return {
      id: randomUUID(),
      name,
      type,
      service: 'debug',
      operation,
      config,
    };
  }

  /**
   * Creates a linear workflow with five consecutive reactions.
   *
   * Each reaction references the output of the previous node.
   */
  function createLinearGraph(): KeyPathGraph {
    const action = createNode('start', 'action', 'manual', {
      message: 'Hello AREA',
    });

    const reactions = Array.from({length: 5}, (_, index) => {
      const previousName = index === 0
        ? 'start'
        : `reaction_${index}`;

      const previousKey = index === 0
        ? 'message'
        : 'text';

      return createNode(
        `reaction_${index + 1}`,
        'reaction',
        'echo',
        {
          text: `{{ ${previousName}.${previousKey} }}`,
        },
      );
    });

    const nodes = [action, ...reactions];

    return {
      nodes,
      edges: nodes.slice(1).map((node, index) => ({
        sourceNodeId: nodes[index].id,
        targetNodeId: node.id,
      })),
    };
  }

  /**
   * Creates a workflow with a condition and five reactions.
   *
   * Both condition branches remain independent.
   */
  function createBranchedGraph(): KeyPathGraph {
    const action = createNode('start', 'action', 'manual', {
      message: 'Hello AREA',
    });

    const condition = createNode(
      'check',
      'condition',
      'condition',
    );

    const firstTrue = createNode(
      'true_first',
      'reaction',
      'echo',
      {
        text: '{{ start.message }}',
      },
    );

    const secondTrue = createNode(
      'true_second',
      'reaction',
      'echo',
      {
        text: '{{ true_first.text }}',
      },
    );

    const thirdTrue = createNode(
      'true_third',
      'reaction',
      'echo',
      {
        text: '{{ true_second.text }}',
      },
    );

    const firstFalse = createNode(
      'false_first',
      'reaction',
      'echo',
      {
        text: '{{ start.message }}',
      },
    );

    const secondFalse = createNode(
      'false_second',
      'reaction',
      'echo',
      {
        text: '{{ false_first.text }}',
      },
    );

    return {
      nodes: [
        action,
        condition,
        firstTrue,
        secondTrue,
        thirdTrue,
        firstFalse,
        secondFalse,
      ],
      edges: [
        {
          sourceNodeId: action.id,
          targetNodeId: condition.id,
        },
        {
          sourceNodeId: condition.id,
          targetNodeId: firstTrue.id,
          branch: 'true',
        },
        {
          sourceNodeId: condition.id,
          targetNodeId: firstFalse.id,
          branch: 'false',
        },
        {
          sourceNodeId: firstTrue.id,
          targetNodeId: secondTrue.id,
        },
        {
          sourceNodeId: secondTrue.id,
          targetNodeId: thirdTrue.id,
        },
        {
          sourceNodeId: firstFalse.id,
          targetNodeId: secondFalse.id,
        },
      ],
    };
  }

  /**
   * Retrieves a node from a test graph by its name.
   */
  function getNode(
    graph: KeyPathGraph,
    name: string,
  ): KeyPathNode {
    const node = graph.nodes.find((item) => item.name === name);

    if (!node) {
      throw new Error(`Test node not found: ${name}`);
    }

    return node;
  }

  it('accepts a linear workflow containing five reactions', () => {
    const graph = createLinearGraph();

    expect(graph.nodes).toHaveLength(6);
    expect(graph.edges).toHaveLength(5);

    expect(() => validate(graph)).not.toThrow();
  });

  it('accepts a conditional workflow containing five reactions', () => {
    const graph = createBranchedGraph();

    expect(graph.nodes).toHaveLength(7);
    expect(graph.edges).toHaveLength(6);

    expect(() => validate(graph)).not.toThrow();
  });

  it('rejects nested conditions', () => {
    const graph = createBranchedGraph();

    const firstTrue = getNode(graph, 'true_first');
    const secondTrue = getNode(graph, 'true_second');

    const nestedCondition = createNode(
      'nested_check',
      'condition',
      'condition',
    );

    const nestedFalse = createNode(
      'nested_false',
      'reaction',
      'echo',
    );

    graph.nodes.push(nestedCondition, nestedFalse);

    graph.edges = graph.edges.filter(
      (edge) => !(
        edge.sourceNodeId === firstTrue.id &&
        edge.targetNodeId === secondTrue.id
      ),
    );

    graph.edges.push(
      {
        sourceNodeId: firstTrue.id,
        targetNodeId: nestedCondition.id,
      },
      {
        sourceNodeId: nestedCondition.id,
        targetNodeId: secondTrue.id,
        branch: 'true',
      },
      {
        sourceNodeId: nestedCondition.id,
        targetNodeId: nestedFalse.id,
        branch: 'false',
      },
    );

    expect(() => structureValidator.validate(graph)).toThrow(
      BadRequestException,
    );

    expect(() => validate(graph)).toThrow(
      BadRequestException,
    );
  });

  it('rejects merged condition branches', () => {
    const graph = createBranchedGraph();

    const thirdTrue = getNode(graph, 'true_third');
    const secondFalse = getNode(graph, 'false_second');

    graph.edges.push({
      sourceNodeId: secondFalse.id,
      targetNodeId: thirdTrue.id,
    });

    expect(() => structureValidator.validate(graph)).toThrow(
      BadRequestException,
    );

    expect(() => validate(graph)).toThrow(
      BadRequestException,
    );
  });

  it('rejects unknown output keys in a structurally valid workflow', () => {
    const graph = createLinearGraph();

    getNode(graph, 'reaction_3').config = {
      text: '{{ reaction_2.unknown }}',
    };

    expect(() => structureValidator.validate(graph)).not.toThrow();

    expect(() => validate(graph)).toThrow(
      'Unknown output key',
    );
  });

  it('rejects unknown node names in a structurally valid workflow', () => {
    const graph = createLinearGraph();

    getNode(graph, 'reaction_3').config = {
      text: '{{ unknown_node.text }}',
    };

    expect(() => structureValidator.validate(graph)).not.toThrow();

    expect(() => validate(graph)).toThrow(
      'Key path references an unknown node',
    );
  });

  it('rejects key paths referencing another condition branch', () => {
    const graph = createBranchedGraph();

    getNode(graph, 'false_second').config = {
      text: '{{ true_first.text }}',
    };

    expect(() => structureValidator.validate(graph)).not.toThrow();

    expect(() => validate(graph)).toThrow(
      'is not accessible',
    );
  });

  it('accepts multiple instances of the same operation', () => {
    const graph = createLinearGraph();

    const reactions = graph.nodes.filter(
      (node) => node.type === 'reaction',
    );

    expect(reactions).toHaveLength(5);

    expect(
      reactions.every(
        (node) => node.operation === 'echo',
      ),
    ).toBe(true);

    expect(
      new Set(reactions.map((node) => node.name)).size,
    ).toBe(5);

    expect(() => validate(graph)).not.toThrow();
  });

  it('accepts key paths referencing multiple previous nodes', () => {
    const graph = createLinearGraph();

    getNode(graph, 'reaction_5').config = {
      text: [
        '{{ start.message }}',
        '{{ reaction_1.text }}',
        '{{ reaction_2.text }}',
        '{{ reaction_3.text }}',
        '{{ reaction_4.text }}',
      ].join(' - '),
    };

    expect(() => validate(graph)).not.toThrow();
  });

  it('rejects duplicate names even when node UUIDs are different', () => {
    const graph = createLinearGraph();

    const first = getNode(graph, 'reaction_1');
    const second = getNode(graph, 'reaction_2');

    expect(first.id).not.toBe(second.id);

    second.name = first.name;

    expect(() => structureValidator.validate(graph)).not.toThrow();

    expect(() => validate(graph)).toThrow(
      'Duplicate node name',
    );
  });
});
