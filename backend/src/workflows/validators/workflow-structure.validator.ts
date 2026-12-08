import { BadRequestException, Injectable } from '@nestjs/common';

/**
 * Represents a node submitted as part of a workflow graph.
 */
export interface WorkflowGraphNode {
  id: string;
  type: string;
}

/**
 * Represents a directed connection between workflow nodes.
 */
export interface WorkflowGraphEdge {
  sourceNodeId: string;
  targetNodeId: string;
  branch?: 'true' | 'false' | null;
}

/**
 * Represents a complete workflow graph.
 */
export interface WorkflowGraph {
  nodes: WorkflowGraphNode[];
  edges: WorkflowGraphEdge[];
}

/**
 * Validates the structure of an AREA workflow.
 *
 * Rules:
 * - Exactly one starting action.
 * - At most one condition.
 * - Exactly two branches for a condition.
 * - Branches cannot merge.
 * - Any number of reactions.
 * - No cycles or unreachable nodes.
 */
@Injectable()
export class WorkflowStructureValidator {
  /**
   * Validates a workflow graph before persistence or activation.
   *
   * @param graph - Workflow graph to validate.
   * @throws BadRequestException when the graph is invalid.
   */
  validate(graph: WorkflowGraph): void {
    if (!graph || !Array.isArray(graph.nodes) || !Array.isArray(graph.edges)) {
      throw new BadRequestException('Invalid workflow graph');
    }

    const { nodes, edges } = graph;
    if (nodes.length == 0) {
      throw new BadRequestException('Workflow must contain at least one node.');
    }

    const nodeMap = new Map(nodes.map((node) => [node.id, node]));
    if (nodeMap.size !== nodes.length) {
      throw new BadRequestException('Dupplicate nodes ids');
    }

    const allowedTypes = new Set(['action', 'condition', 'reaction']);
    for (const node of nodes) {
      if (!allowedTypes.has(node.type)) {
        throw new BadRequestException('Unknow node type');
      }
    }

    const actions = nodes.filter((node) => node.type === 'action');
    if (actions.length !== 1) {
      throw new BadRequestException('Workflow must have only one action');
    }

    const conditions = nodes.filter((node) => node.type === 'condition');
    if (conditions.length > 1) {
      throw new BadRequestException(
        'Workflow cannot have more than one condition',
      );
    }

    const outgoing = new Map<string, WorkflowGraphEdge[]>();
    const incoming = new Map<string, WorkflowGraphEdge[]>();
    for (const node of nodes) {
      outgoing.set(node.id, []);
      incoming.set(node.id, []);
    }

    const edgeKeys = new Set<string>();
    for (const edge of edges) {
      const source = nodeMap.get(edge.sourceNodeId);
      const target = nodeMap.get(edge.targetNodeId);

      if (!source || !target) {
        throw new BadRequestException('Edge references an unknown node');
      }

      if (edge.sourceNodeId === edge.targetNodeId) {
        throw new BadRequestException('Self referencing is forbidden.');
      }

      const edgeKey = `${edge.sourceNodeId}:${edge.targetNodeId}`;
      if (edgeKeys.has(edgeKey)) {
        throw new BadRequestException('Dupplicate edge');
      }
      edgeKeys.add(edgeKey);

      if (source.type !== 'condition' && edge.branch != null) {
        throw new BadRequestException('Only condition edge may habe a branch');
      }
      outgoing.get(edge.sourceNodeId)!.push(edge);
      incoming.get(edge.targetNodeId)!.push(edge);
    }

    const action = actions[0];

    if (incoming.get(action.id)!.length !== 0) {
      throw new BadRequestException('First Action cannot have incoming edge');
    }

    for (const node of nodes) {
      const nodeOutgoing = outgoing.get(node.id)!;
      const nodeIncomming = incoming.get(node.id)!;

      if (node.type !== 'action' && nodeIncomming.length !== 1) {
        throw new BadRequestException(
          `Node ${node.id} must have 1 incoming edges`,
        );
      }

      if (node.type === 'condition') {
        this.validateConditionEdges(nodeOutgoing);
      } else if (nodeOutgoing.length > 1) {
        throw new BadRequestException(
          `Node ${node.id} cannot have multiple outgoing edges`,
        );
      }
    }

    this.validateReachability(action.id, outgoing, nodes.length);
  }

  /**
   * Ensures a condition has exactly one true and one false branch.
   *
   * @param edges - Condition's outgoing edges.
   */
  private validateConditionEdges(edges: WorkflowGraphEdge[]): void {
    if (edges.length !== 2) {
      throw new BadRequestException('Condition must have exactly two branches');
    }

    const branches = new Set(edges.map((edge) => edge.branch));

    if (
      branches.size !== 2 ||
      !branches.has('true') ||
      !branches.has('false')
    ) {
      throw new BadRequestException(
        'Condition must have on true and one false branch',
      );
    }
  }

  /**
   * Detects cycles and unreachable nodes using depth-first search.
   *
   * @param actionId - Starting action identifier.
   * @param outgoing - Adjacency list.
   * @param expectedCount - Total node count.
   */
  private validateReachability(
    actionId: string,
    outgoing: Map<string, WorkflowGraphEdge[]>,
    expectedCount: number,
  ): void {
    const visited = new Set<string>();
    const visiting = new Set<string>();

    const visit = (nodeId: string): void => {
      if (visiting.has(nodeId)) {
        throw new BadRequestException('Workflow contains a cycle');
      }

      if (visited.has(nodeId)) {
        return;
      }

      visiting.add(nodeId);

      for (const edge of outgoing.get(nodeId) ?? []) {
        visit(edge.targetNodeId);
      }

      visiting.delete(nodeId);
      visited.add(nodeId);
    };

    visit(actionId);

    if (visited.size !== expectedCount) {
      throw new BadRequestException('Workflow contains unreachable nodes');
    }
  }
}
