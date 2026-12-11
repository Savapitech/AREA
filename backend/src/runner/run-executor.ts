import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { NodeRegistry } from '../nodes/node-registry.service';
import type { NodeOutput, NodeType } from '../nodes/node-type';
import type { Node } from '../workflows/entities/node.entity';
import { NodeResult } from '../workflows/entities/node-result.entity';
import { Run } from '../workflows/entities/run.entity';
import type { Workflow } from '../workflows/entities/workflow.entity';
import { substituteKeyPath } from '../workflows/keyPaths/substituteKeyPaths';

/**
 * Walks the nodes of a run, from its Action to the end of one branch, and
 * records what each node received and returned.
 */
@Injectable()
export class RunExecutor {
  constructor(
    @InjectRepository(Run) private readonly runs: Repository<Run>,
    @InjectRepository(NodeResult)
    private readonly results: Repository<NodeResult>,
    private readonly registry: NodeRegistry,
  ) {}

  /**
   * Executes the nodes one after the other. The first node that fails stops
   * the run: the error names it, and the nodes already executed are not undone.
   *
   * A run taken back from a runner that died goes on where it stopped: a node
   * that succeeded is not executed again, its recorded output is used. The
   * node that was running is executed again, as its effect may not have
   * happened.
   */
  async execute(runId: string): Promise<void> {
    const { workflow, event } = await this.runs.findOneOrFail({
      where: { id: runId },
      relations: { workflow: { nodes: true, edges: true } },
    });
    const previous = new Map(
      (await this.results.find({ where: { runId } })).map((r) => [r.nodeId, r]),
    );

    const outputs: Record<string, NodeOutput> = {};
    let node = workflow.nodes.find((n) => n.type === 'action');
    while (node) {
      const result = previous.get(node.id);
      try {
        if (result?.status === 'failed') throw new Error(result.error ?? '');
        outputs[node.name] =
          result?.status === 'succeeded'
            ? (result.output ?? {})
            : await this.executeNode(
                runId,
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
    runId: string,
    node: Node,
    userId: string,
    event: Record<string, unknown>,
    outputs: Record<string, NodeOutput>,
  ): Promise<NodeOutput> {
    const key = { runId, nodeId: node.id };
    const startedAt = new Date();
    let input: Record<string, unknown> | null = null;
    try {
      const type = this.registry.get(node.service, node.operation);
      if (!type) {
        throw new Error(`unknown operation ${node.service}.${node.operation}`);
      }
      input = textParams(type, substituteKeyPath(node.config, outputs));
      await this.save({ ...key, status: 'running', input, startedAt });

      const output = await type.execute({
        config: input,
        event: type.kind === 'action' ? event : undefined,
        userId,
      });
      await this.save({
        ...key,
        status: 'succeeded',
        input,
        output,
        startedAt,
        finishedAt: new Date(),
      });
      return output;
    } catch (error) {
      await this.save({
        ...key,
        status: 'failed',
        input,
        error: (error as Error).message,
        startedAt,
        finishedAt: new Date(),
      });
      throw error;
    }
  }

  /** Writes the only result of a node in a run, replacing the one left by a dead runner. */
  private async save(result: Partial<NodeResult>): Promise<void> {
    const row = { output: null, error: null, finishedAt: null, ...result };
    // TypeORM does not accept unknown values in a jsonb column here.
    await this.results.upsert(row as never, ['runId', 'nodeId']);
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
