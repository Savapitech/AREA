import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { NodeRegistry } from '../nodes/node-registry.service';
import type { NodeOutput, NodeType } from '../nodes/node-type';
import type { Node } from '../workflows/entities/node.entity';
import { Run } from '../workflows/entities/run.entity';
import type { Workflow } from '../workflows/entities/workflow.entity';
import { substituteKeyPath } from '../workflows/keyPaths/substituteKeyPaths';

/** Walks the nodes of a run, from its Action to the end of one branch. */
@Injectable()
export class RunExecutor {
  constructor(
    @InjectRepository(Run) private readonly runs: Repository<Run>,
    private readonly registry: NodeRegistry,
  ) {}

  /**
   * Executes the nodes one after the other. The first node that fails stops
   * the run: the error names it, and the nodes already executed are not undone.
   */
  async execute(runId: string): Promise<void> {
    const { workflow, event } = await this.runs.findOneOrFail({
      where: { id: runId },
      relations: { workflow: { nodes: true, edges: true } },
    });

    const outputs: Record<string, NodeOutput> = {};
    let node = workflow.nodes.find((n) => n.type === 'action');
    while (node) {
      try {
        outputs[node.name] = await this.executeNode(
          node,
          workflow.userId,
          event,
          outputs,
        );
      } catch (error) {
        throw new Error(`node ${node.name}: ${(error as Error).message}`, {
          cause: error,
        });
      }
      node = nextNode(workflow, node, outputs[node.name]);
    }
  }

  private async executeNode(
    node: Node,
    userId: string,
    event: Record<string, unknown>,
    outputs: Record<string, NodeOutput>,
  ): Promise<NodeOutput> {
    const type = this.registry.get(node.service, node.operation);
    if (!type) {
      throw new Error(`unknown operation ${node.service}.${node.operation}`);
    }
    return type.execute({
      config: textParams(type, substituteKeyPath(node.config, outputs)),
      event: type.kind === 'action' ? event : undefined,
      userId,
    });
  }
}

/** The node after this one. A condition chooses the branch with its result. */
function nextNode(
  workflow: Workflow,
  node: Node,
  output: NodeOutput,
): Node | undefined {
  const branch =
    node.type === 'condition' ? (output.result ? 'true' : 'false') : null;
  const edge = workflow.edges.find(
    (e) => e.sourceNodeId === node.id && e.branch === branch,
  );
  return edge && workflow.nodes.find((n) => n.id === edge.targetNodeId);
}

/**
 * A key path alone in a text parameter may give a number, such as the number
 * of an issue: the node expects a text.
 */
function textParams(
  type: NodeType,
  config: Record<string, unknown>,
): Record<string, unknown> {
  const result = { ...config };
  for (const { name, type: expected } of type.params) {
    const value = result[name];
    if (
      expected === 'string' &&
      (typeof value === 'number' || typeof value === 'boolean')
    ) {
      result[name] = String(value);
    }
  }
  return result;
}
