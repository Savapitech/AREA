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
