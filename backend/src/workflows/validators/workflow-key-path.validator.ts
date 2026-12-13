import { BadRequestException, Injectable } from '@nestjs/common';
import { NodeRegistry } from '../../nodes/node-registry.service';
import type {
  WorkflowGraphNode,
  WorkflowGraphEdge,
} from './workflow-structure.validator';

/**
 * Represents a named workflow node containing configuration.
 */
export interface KeyPathNode extends WorkflowGraphNode {
  name: string;
  service: string;
  operation: string;
  config?: Record<string, unknown> | null;
}

/**
 * Represents a workflow graph used for key path validation.
 */
export interface KeyPathGraph {
  nodes: KeyPathNode[];
  edges: WorkflowGraphEdge[];
}

/**
 * Validates references to outputs declared by previous workflow nodes.
 *
 * Key paths use the format {{ node_name.outputKey }}.
 * Graph relationships still use node UUIDs.
 */
@Injectable()
export class WorkflowKeyPathValidator {
  constructor(private readonly nodeRegistry: NodeRegistry) {}

  /**
   * Validates node names and all key paths in the workflow.
   *
   * The workflow structure must already be valid.
   *
   * @param graph - Workflow graph to validate.
   * @throws BadRequestException when a name or key path is invalid.
   */
  validate(graph: KeyPathGraph): void {
    const nodesByName = new Map<string, KeyPathNode>();

    for (const node of graph.nodes) {
      if (
        typeof node.name !== 'string' ||
        node.name.length > 100 ||
        !/^[a-z][a-z0-9_]*$/.test(node.name)
      ) {
        throw new BadRequestException(`Invalid node name: ${node.name}`);
      }

      if (nodesByName.has(node.name)) {
        throw new BadRequestException(`Duplicate node name: ${node.name}`);
      }
      nodesByName.set(node.name, node);
    }

    const parents = new Map(
      graph.edges.map((edge) => [edge.targetNodeId, edge.sourceNodeId]),
    );

    for (const node of graph.nodes) {
      this.validateValue(node.config ?? {}, node, nodesByName, parents);
    }
  }

  /**
   * Recursively searches configuration values for key paths.
   *
   * Supports strings, arrays and nested objects.
   */
  private validateValue(
    value: unknown,
    currentNode: KeyPathNode,
    nodesByName: Map<string, KeyPathNode>,
    parents: Map<string, string>,
  ): void {
    if (typeof value === 'string') {
      this.validateString(value, currentNode, nodesByName, parents);
      return;
    }

    if (Array.isArray(value)) {
      for (const item of value) {
        this.validateValue(item, currentNode, nodesByName, parents);
      }
      return;
    }

    if (value !== null && typeof value === 'object') {
      for (const item of Object.values(value)) {
        this.validateValue(item, currentNode, nodesByName, parents);
      }
    }
  }

  /**
   * Extracts all key paths contained in a configuration string.
   */
  private validateString(
    value: string,
    currentNode: KeyPathNode,
    nodesByName: Map<string, KeyPathNode>,
    parents: Map<string, string>,
  ): void {
    const references = value.matchAll(/\{\{([\s\S]*?)\}\}|\{\{/g);

    for (const reference of references) {
      const expression = reference[1];
      if (expression === undefined) {
        throw new BadRequestException('Unclosed key path');
      }

      const path = /^\s*([a-z][a-z0-9_]*)\.([A-Za-z_][A-Za-z0-9_]*)\s*$/.exec(
        expression,
      );
      if (!path) {
        throw new BadRequestException(`Invalid key path: ${expression}`);
      }

      const sourceNodeName = path[1];
      const outputKey = path[2];
      this.validateReference(
        sourceNodeName,
        outputKey,
        currentNode,
        nodesByName,
        parents,
      );
    }
  }

  /**
   * Checks that the referenced node exists, is accessible
   * and declares the requested output key.
   */
  private validateReference(
    sourceNodeName: string,
    outputKey: string,
    currentNode: KeyPathNode,
    nodesByName: Map<string, KeyPathNode>,
    parents: Map<string, string>,
  ): void {
    const sourceNode = nodesByName.get(sourceNodeName);

    if (!sourceNode) {
      throw new BadRequestException(
        `Key path references an unknown node: ${sourceNodeName}`,
      );
    }

    if (!this.isAncestor(sourceNode.id, currentNode.id, parents)) {
      throw new BadRequestException(
        `Node "${sourceNodeName}" is not accessible from node "${currentNode.name}"`,
      );
    }

    const nodeType = this.nodeRegistry.get(
      sourceNode.service,
      sourceNode.operation,
    );

    if (!nodeType) {
      throw new BadRequestException(
        `Unknown node operation: ${sourceNode.service}.${sourceNode.operation}`,
      );
    }

    if (nodeType.kind !== sourceNode.type) {
      throw new BadRequestException(
        `Invalid node kind for ${sourceNode.service}.${sourceNode.operation}`,
      );
    }

    if (!nodeType.outputKeys.includes(outputKey)) {
      throw new BadRequestException(
        `Unknown output key "${outputKey}" on node "${sourceNodeName}"`,
      );
    }
  }

  /**
   * Checks whether a node is an ancestor of the current node.
   *
   * UUIDs are used internally to follow graph relationships.
   */
  private isAncestor(
    sourceNodeId: string,
    currentNodeId: string,
    parents: Map<string, string>,
  ): boolean {
    if (sourceNodeId === currentNodeId) {
      return false;
    }
    const visited = new Set<string>();
    let parentId = parents.get(currentNodeId);
    while (parentId !== undefined && !visited.has(parentId)) {
      if (parentId === sourceNodeId) {
        return true;
      }
      visited.add(parentId);
      parentId = parents.get(parentId);
    }
    return false;
  }
}
