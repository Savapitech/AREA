import type { Node } from '@xyflow/react';
import { ConditionNode, ReactionNode, TriggerNode } from './nodes';

export type NodeKind = 'action' | 'condition' | 'reaction';
export type BuilderNodeData = {
  name: string;
  service: string | null;
  operation: string | null;
  config: Record<string, unknown>;
};
export type BuilderNode = Node<BuilderNodeData, NodeKind>;

export function emptyNodeData(name: string): BuilderNodeData {
  return { name, service: null, operation: null, config: {} };
}
export function nextNodeName(kind: NodeKind, nodes: BuilderNode[]): string {
  if (kind === 'action') {
    return 'trigger';
  }
  const used = new Set(nodes.map((node) => node.data.name));

  for (let i = 1; ; i++) {
    const name = `${kind}_${i}`;

    if (!used.has(name)) {
      return name;
    }
  }
}
export const nodeTypes = {
  action: TriggerNode,
  condition: ConditionNode,
  reaction: ReactionNode,
};

export const CATALOGUE_KEYS = {
  action: 'actions',
  condition: 'conditions',
  reaction: 'reactions',
} as const;
