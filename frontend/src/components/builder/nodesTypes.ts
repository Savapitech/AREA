import type { Node } from '@xyflow/react';
import { ConditionNode, ReactionNode, TriggerNode } from './nodes';

export type NodeKind = 'action' | 'condition' | 'reaction';
export type BuilderNodeData = {
  service: string | null;
  operation: string | null;
  config: Record<string, unknown>;
};
export type BuilderNode = Node<BuilderNodeData, NodeKind>;

export function emptyNodeData(): BuilderNodeData {
  return { service: null, operation: null, config: {} };
}

export const nodeTypes = {
  action: TriggerNode,
  condition: ConditionNode,
  reaction: ReactionNode,
};
