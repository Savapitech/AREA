import type { Connection, Edge } from '@xyflow/react';

function findParent(nodeId: string, edges: Edge[]): string | undefined {
  return edges.find((edge) => edge.target === nodeId)?.source;
}

function createsCycle(source: string, target: string, edges: Edge[]): boolean {
  for (
    let current: string | undefined = source;
    current;
    current = findParent(current, edges)
  ) {
    if (current === target) {
      return true;
    }
  }
  return false;
}

export function canConnect(
  connection: Connection | Edge,
  edges: Edge[],
): boolean {
  const { source, target } = connection;
  const sourceHandle = connection.sourceHandle ?? null;

  if (source === target) {
    return false;
  }
  if (edges.some((edge) => edge.target === target)) {
    return false;
  }
  if (
    edges.some(
      (edge) =>
        edge.source === source && (edge.sourceHandle ?? null) === sourceHandle,
    )
  ) {
    return false;
  }
  return !createsCycle(source, target, edges);
}
