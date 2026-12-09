import type { Edge } from '@xyflow/react';
import type { CatalogueOperation, CatalogueService } from '../../api/catalogue';
import { CATALOGUE_KEYS, type BuilderNode } from './nodesTypes';

export type KeyPathOption = {
  node: string;
  key: string;
  path: string;
};

export function findOperation(
  catalogue: CatalogueService[],
  node: BuilderNode,
): CatalogueOperation | undefined {
  if (!node.type) {
    return undefined;
  }
  return catalogue
    .find((s) => s.name === node.data.service)
    ?.[CATALOGUE_KEYS[node.type]].find((o) => o.name === node.data.operation);
}

export function availableKeyPaths(
  nodeId: string,
  nodes: BuilderNode[],
  edges: Edge[],
  catalogue: CatalogueService[],
): KeyPathOption[] {
  const ancestors: BuilderNode[] = [];
  const visited = new Set<string>();
  let parentId = edges.find((edge) => edge.target === nodeId)?.source;

  while (parentId !== undefined && !visited.has(parentId)) {
    const currentId = parentId;
    const parent = nodes.find((node) => node.id === currentId);

    visited.add(currentId);
    if (parent) {
      ancestors.unshift(parent);
    }
    parentId = edges.find((edge) => edge.target === currentId)?.source;
  }

  return ancestors.flatMap((ancestor) =>
    (findOperation(catalogue, ancestor)?.outputKeys ?? []).map((key) => ({
      node: ancestor.data.name,
      key,
      path: `{{ ${ancestor.data.name}.${key} }}`,
    })),
  );
}
