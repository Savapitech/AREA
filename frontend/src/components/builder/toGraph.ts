import type { Edge } from '@xyflow/react';
import type { WorkflowGraph } from '../../api/workflow';
import type { BuilderNode, NodeKind } from './nodesTypes';

export function toGraph(nodes: BuilderNode[], edges: Edge[]): WorkflowGraph {
  return {
    nodes: nodes.map((node, index) => ({
      id: node.id,
      name: node.data.name,
      type: node.type as NodeKind,
      service: node.data.service ?? '',
      operation: node.data.operation ?? '',
      config: node.data.config,
      position: index,
    })),
    edges: edges.map((edge) => ({
      sourceNodeId: edge.source,
      targetNodeId: edge.target,
      branch:
        edge.sourceHandle === 'true' || edge.sourceHandle === 'false'
          ? edge.sourceHandle
          : null,
    })),
  };
}

export function withNewIds(graph: WorkflowGraph): WorkflowGraph {
  const ids = new Map(
    graph.nodes.map((node) => [node.id, crypto.randomUUID()]),
  );

  return {
    nodes: graph.nodes.map((node) => ({
      ...node,
      id: ids.get(node.id) as string,
    })),
    edges: graph.edges.map((edge) => ({
      ...edge,
      sourceNodeId: ids.get(edge.sourceNodeId) as string,
      targetNodeId: ids.get(edge.targetNodeId) as string,
    })),
  };
}
