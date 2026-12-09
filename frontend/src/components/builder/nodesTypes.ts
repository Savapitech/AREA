import type { Node } from '@xyflow/react';
import { ConditionNode, ReactionNode, TriggerNode } from './nodes';

export type NodeKind = 'action' | 'condition' | 'reaction';
export type BuilderNode = Node<Record<string, never>, NodeKind>;

export const nodeTypes = {
  action: TriggerNode,
  condition: ConditionNode,
  reaction: ReactionNode,
};
