import { BadRequestException } from '@nestjs/common';
import {
  WorkflowGraph,
  WorkflowStructureValidator,
} from './workflow-structure.validator';

/**
 * Tests workflow graph structure validation.
 */
describe('WorkflowStructureValidator', () => {
  let validator: WorkflowStructureValidator;

  beforeEach(() => {
    validator = new WorkflowStructureValidator();
  });

  it('accepts a workflow with one action and multiple reactions', () => {
    const graph: WorkflowGraph = {
      nodes: [
        { id: 'action', type: 'action' },
        { id: 'reaction-1', type: 'reaction' },
        { id: 'reaction-2', type: 'reaction' },
        { id: 'reaction-3', type: 'reaction' },
      ],
      edges: [
        { sourceNodeId: 'action', targetNodeId: 'reaction-1' },
        { sourceNodeId: 'reaction-1', targetNodeId: 'reaction-2' },
        { sourceNodeId: 'reaction-2', targetNodeId: 'reaction-3' },
      ],
    };

    expect(() => validator.validate(graph)).not.toThrow();
  });

  it('accepts a condition with two separate branches', () => {
    const graph: WorkflowGraph = {
      nodes: [
        { id: 'action', type: 'action' },
        { id: 'condition', type: 'condition' },
        { id: 'reaction-true', type: 'reaction' },
        { id: 'reaction-false', type: 'reaction' },
      ],
      edges: [
        { sourceNodeId: 'action', targetNodeId: 'condition' },
        {
          sourceNodeId: 'condition',
          targetNodeId: 'reaction-true',
          branch: 'true',
        },
        {
          sourceNodeId: 'condition',
          targetNodeId: 'reaction-false',
          branch: 'false',
        },
      ],
    };

    expect(() => validator.validate(graph)).not.toThrow();
  });

  it('rejects multiple conditions', () => {
    const graph: WorkflowGraph = {
      nodes: [
        { id: 'action', type: 'action' },
        { id: 'condition-1', type: 'condition' },
        { id: 'condition-2', type: 'condition' },
      ],
      edges: [],
    };

    expect(() => validator.validate(graph)).toThrow(
      'Workflow cannot have more than one condition',
    );
  });

  it('rejects a condition without two branches', () => {
    const graph: WorkflowGraph = {
      nodes: [
        { id: 'action', type: 'action' },
        { id: 'condition', type: 'condition' },
        { id: 'reaction', type: 'reaction' },
      ],
      edges: [
        { sourceNodeId: 'action', targetNodeId: 'condition' },
        {
          sourceNodeId: 'condition',
          targetNodeId: 'reaction',
          branch: 'true',
        },
      ],
    };

    expect(() => validator.validate(graph)).toThrow(
      'Condition must have exactly two branches',
    );
  });

  it('rejects merging branches', () => {
    const graph: WorkflowGraph = {
      nodes: [
        { id: 'action', type: 'action' },
        { id: 'condition', type: 'condition' },
        { id: 'true-reaction', type: 'reaction' },
        { id: 'false-reaction', type: 'reaction' },
        { id: 'merged-reaction', type: 'reaction' },
      ],
      edges: [
        { sourceNodeId: 'action', targetNodeId: 'condition' },
        {
          sourceNodeId: 'condition',
          targetNodeId: 'true-reaction',
          branch: 'true',
        },
        {
          sourceNodeId: 'condition',
          targetNodeId: 'false-reaction',
          branch: 'false',
        },
        {
          sourceNodeId: 'true-reaction',
          targetNodeId: 'merged-reaction',
        },
        {
          sourceNodeId: 'false-reaction',
          targetNodeId: 'merged-reaction',
        },
      ],
    };

    expect(() => validator.validate(graph)).toThrow(
      BadRequestException,
    );
  });

  it('rejects cycles', () => {
    const graph: WorkflowGraph = {
      nodes: [
        { id: 'action', type: 'action' },
        { id: 'reaction-1', type: 'reaction' },
        { id: 'reaction-2', type: 'reaction' },
      ],
      edges: [
        { sourceNodeId: 'action', targetNodeId: 'reaction-1' },
        { sourceNodeId: 'reaction-1', targetNodeId: 'reaction-2' },
        { sourceNodeId: 'reaction-2', targetNodeId: 'reaction-1' },
      ],
    };

    expect(() => validator.validate(graph)).toThrow(
      BadRequestException,
    );
  });

  it('rejects disconnected nodes', () => {
    const graph: WorkflowGraph = {
      nodes: [
        { id: 'action', type: 'action' },
        { id: 'reaction', type: 'reaction' },
      ],
      edges: [],
    };

    expect(() => validator.validate(graph)).toThrow(
      BadRequestException,
    );
  });

  it('rejects edges referencing unknown nodes', () => {
    const graph: WorkflowGraph = {
      nodes: [{ id: 'action', type: 'action' }],
      edges: [
        {
          sourceNodeId: 'action',
          targetNodeId: 'unknown',
        },
      ],
    };

    expect(() => validator.validate(graph)).toThrow(
      'Edge references an unknown node',
    );
  });
});

describe('WorkflowStructureValidator - additional cases', () => {
  const validator = new WorkflowStructureValidator();

  const linear = (): WorkflowGraph => ({
    nodes: [
      { id: 'action', type: 'action' },
      { id: 'reaction-1', type: 'reaction' },
    ],
    edges: [
      {
        sourceNodeId: 'action',
        targetNodeId: 'reaction-1',
      },
    ],
  });

  it('accepts five reactions in a linear sequence', () => {
    const nodes = [
      { id: 'action', type: 'action' },
      ...Array.from({ length: 5 }, (_, i) => ({
        id: `reaction-${i + 1}`,
        type: 'reaction',
      })),
    ];

    const edges = Array.from({ length: 5 }, (_, i) => ({
      sourceNodeId:
        i === 0 ? 'action' : `reaction-${i}`,
      targetNodeId: `reaction-${i + 1}`,
    }));

    expect(() =>
      validator.validate({ nodes, edges }),
    ).not.toThrow();
  });

  it('rejects duplicate node IDs', () => {
    const graph = linear();

    graph.nodes.push({
      id: 'reaction-1',
      type: 'reaction',
    });

    expect(() =>
      validator.validate(graph),
    ).toThrow(BadRequestException);
  });

  it('rejects a second starting action', () => {
    const graph = linear();

    graph.nodes.push({
      id: 'action-2',
      type: 'action',
    });

    expect(() =>
      validator.validate(graph),
    ).toThrow('Workflow must have only one action');
  });

  it('rejects a branch label on a reaction edge', () => {
    const graph = linear();

    graph.edges[0].branch = 'true';

    expect(() =>
      validator.validate(graph),
    ).toThrow(BadRequestException);
  });

  it('rejects duplicate edges', () => {
    const graph = linear();

    graph.edges.push({ ...graph.edges[0] });

    expect(() =>
      validator.validate(graph),
    ).toThrow(BadRequestException);
  });

  it('rejects a self-loop', () => {
    const graph = linear();

    graph.edges.push({
      sourceNodeId: 'reaction-1',
      targetNodeId: 'reaction-1',
    });

    expect(() =>
      validator.validate(graph),
    ).toThrow(BadRequestException);
  });

  it('rejects two true branches', () => {
    const graph: WorkflowGraph = {
      nodes: [
        { id: 'action', type: 'action' },
        { id: 'condition', type: 'condition' },
        { id: 'yes', type: 'reaction' },
        { id: 'no', type: 'reaction' },
      ],
      edges: [
        {
          sourceNodeId: 'action',
          targetNodeId: 'condition',
        },
        {
          sourceNodeId: 'condition',
          targetNodeId: 'yes',
          branch: 'true',
        },
        {
          sourceNodeId: 'condition',
          targetNodeId: 'no',
          branch: 'true',
        },
      ],
    };

    expect(() =>
      validator.validate(graph),
    ).toThrow(BadRequestException);
  });

  it('rejects two branches connecting to the same reaction', () => {
    const graph: WorkflowGraph = {
      nodes: [
        { id: 'action', type: 'action' },
        { id: 'condition', type: 'condition' },
        { id: 'same', type: 'reaction' },
      ],
      edges: [
        {
          sourceNodeId: 'action',
          targetNodeId: 'condition',
        },
        {
          sourceNodeId: 'condition',
          targetNodeId: 'same',
          branch: 'true',
        },
        {
          sourceNodeId: 'condition',
          targetNodeId: 'same',
          branch: 'false',
        },
      ],
    };

    expect(() =>
      validator.validate(graph),
    ).toThrow(BadRequestException);
  });
});
