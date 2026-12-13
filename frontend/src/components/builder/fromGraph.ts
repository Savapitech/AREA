import type { Edge } from '@xyflow/react';
import type { StoredWorkflow } from '../../api/workflow';
import type { BuilderNode, NodeKind } from './nodesTypes';

const GAP_X = 240;
const GAP_Y = 120;

type StoredGraph = Pick<StoredWorkflow, 'nodes' | 'edges'>;

function rowsFromTrigger(graph: StoredGraph): Map<string, number> {
  const depth = new Map<string, number>();
  const trigger = (graph.nodes ?? []).find((node) => node.type === 'action');

  if (!trigger) {
    return depth;
  }
  depth.set(trigger.id, 0);
  const queue = [trigger.id];

  while (queue.length > 0) {
    const id = queue.shift() as string;
    const row = depth.get(id) ?? 0;

    for (const edge of graph.edges ?? []) {
      if (edge.sourceNodeId === id && !depth.has(edge.targetNodeId)) {
        depth.set(edge.targetNodeId, row + 1);
        queue.push(edge.targetNodeId);
      }
    }
  }
  return depth;
}

export function fromGraph(graph: StoredGraph): {
  nodes: BuilderNode[];
  edges: Edge[];
} {
  const depth = rowsFromTrigger(graph);
  const usedColumns = new Map<number, number>();

  const nodes = [...(graph.nodes ?? [])]
    .sort((a, b) => a.position - b.position)
    .map((node): BuilderNode => {
      const row = depth.get(node.id) ?? 0;
      const column = usedColumns.get(row) ?? 0;

      usedColumns.set(row, column + 1);
      return {
        id: node.id,
        type: node.type as NodeKind,
        position: { x: column * GAP_X, y: row * GAP_Y },
        deletable: node.type !== 'action',
        data: {
          name: node.name,
          service: node.service,
          operation: node.operation,
          config: node.config,
        },
      };
    });

  const edges = (graph.edges ?? []).map((edge): Edge => ({
    id: edge.id,
    source: edge.sourceNodeId,
    target: edge.targetNodeId,
    sourceHandle: edge.branch,
  }));

  return { nodes, edges };
}
