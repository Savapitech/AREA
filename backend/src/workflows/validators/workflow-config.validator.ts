import { BadRequestException, Injectable } from '@nestjs/common';
import { NodeRegistry } from '../../nodes/node-registry.service';
import type { KeyPathNode } from './workflow-key-path.validator';

/**
 * Validates the configuration of every node with the rules of its node type,
 * so that a workflow missing a parameter is refused before its first run.
 */
@Injectable()
export class WorkflowConfigValidator {
  constructor(private readonly nodeRegistry: NodeRegistry) {}

  /**
   * @param graph - Workflow graph to validate.
   * @throws BadRequestException with the errors of all the nodes.
   */
  validate(graph: { nodes: KeyPathNode[] }): void {
    const errors = graph.nodes.flatMap((node) =>
      this.validateNode(node).map((error) => `Node ${node.id}: ${error}`),
    );
    if (errors.length > 0) throw new BadRequestException(errors);
  }

  private validateNode(node: KeyPathNode): string[] {
    const type = this.nodeRegistry.get(node.service, node.operation);
    if (type?.kind !== node.type) {
      return [`unknown ${node.type} ${node.service}.${node.operation}`];
    }
    return type.validate(node.config ?? {});
  }
}
