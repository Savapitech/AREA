import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';

import { DataSource, EntityManager, In, Repository } from 'typeorm';

import { Workflow } from './entities/workflow.entity';
import { Node } from './entities/node.entity';
import { Edge } from './entities/edge.entity';
import { Run } from './entities/run.entity';
import { CreateWorkflowDto } from './dto/create-workflow.dto';
import { UpdateWorkflowDto } from './dto/update-workflow.dto';
import { WorkflowGraphDto } from './dto/workflow-graph.dto';
import { WorkflowStructureValidator } from './validators/workflow-structure.validator';
import { WorkflowKeyPathValidator } from './validators/workflow-key-path.validator';
import { WorkflowConfigValidator } from './validators/workflow-config.validator';

/**
 * Manages workflows owned by AREA users.
 *
 * Every operation is scoped to the authenticated user to prevent
 * unauthorized access to other users' workflows.
 */
@Injectable()
export class WorkflowsService {
  constructor(
    @InjectRepository(Workflow)
    private readonly workflowRepository: Repository<Workflow>,
    private readonly structureValidator: WorkflowStructureValidator,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly keyPathValidator: WorkflowKeyPathValidator,
    private readonly configValidator: WorkflowConfigValidator,
  ) {}
  /**
   * Creates a workflow after validating its graph structure.
   *
   * Workflow metadata, nodes and edges are persisted atomically.
   *
   * @param userId - Authenticated user identifier.
   * @param dto - Workflow creation payload.
   * @returns Created workflow.
   */
  async create(userId: string, dto: CreateWorkflowDto): Promise<Workflow> {
    this.structureValidator.validate(dto.graph);
    this.keyPathValidator.validate(dto.graph);
    this.configValidator.validate(dto.graph);

    return this.dataSource.transaction(async (manager) => {
      const workflow = manager.create(Workflow, {
        userId,
        name: dto.name,
        enabled: false,
      });

      const savedWorkflow = await manager.save(Workflow, workflow);
      await this.saveGraph(manager, savedWorkflow.id, dto.graph);
      return savedWorkflow;
    });
  }

  /**
   * Returns all workflows belonging to an AREA user.
   */
  async findAll(userId: string): Promise<Workflow[]> {
    return this.workflowRepository.find({
      where: { userId },
      order: { created_at: 'DESC' },
    });
  }

  /**
   * Retrieves a workflow only if it belongs to the requesting user.
   *
   * Returns 404 for both unknown and unauthorized workflow IDs,
   * avoiding disclosure of another user's resources.
   */
  async findOne(userId: string, workflowId: string): Promise<Workflow> {
    const workflow = await this.workflowRepository.findOne({
      where: { userId, id: workflowId },
      relations: {
        nodes: true,
        edges: true,
      },
    });

    if (!workflow) {
      throw new NotFoundException('Workflow not found');
    }

    return workflow;
  }

  /**
   * Updates workflow metadata and optionally replaces its graph.
   *
   * Graph updates are allowed only for disabled workflows without
   * execution history.
   *
   * @param userId - Authenticated user identifier.
   * @param workflowId - Workflow identifier.
   * @param dto - Requested modifications.
   * @returns Updated workflow.
   */
  async update(
    userId: string,
    workflowId: string,
    dto: UpdateWorkflowDto,
  ): Promise<Workflow> {
    if (dto.graph !== undefined) {
      this.structureValidator.validate(dto.graph);
      this.keyPathValidator.validate(dto.graph);
      this.configValidator.validate(dto.graph);
    }

    return this.dataSource.transaction(async (manager) => {
      const workflow = await manager.findOne(Workflow, {
        where: { id: workflowId, userId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!workflow) {
        throw new NotFoundException('Workflow not found');
      }

      if (dto.graph !== undefined) {
        if (workflow.enabled) {
          throw new BadRequestException(
            'Disable the workflow before modifying its graph',
          );
        }

        const runCount = await manager.count(Run, {
          where: { workflowId },
        });

        if (runCount > 0) {
          throw new BadRequestException(
            'Cannot replace the graph of a workflow with execution history',
          );
        }

        await this.saveGraph(manager, workflow.id, dto.graph);
      }

      if (dto.name !== undefined) {
        workflow.name = dto.name;
      }

      return manager.save(Workflow, workflow);
    });
  }

  /**
   * Enables a workflow only if its stored graph is valid.
   *
   * Validates the current database state before activation.
   *
   * @param userId - Authenticated user identifier.
   * @param workflowId - Workflow identifier.
   * @returns Enabled workflow.
   */
  async enable(userId: string, workflowId: string): Promise<Workflow> {
    return this.dataSource.transaction(async (manager) => {
      const workflow = await manager.findOne(Workflow, {
        where: { id: workflowId, userId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!workflow) {
        throw new NotFoundException('Workflow not found');
      }
      const nodes = await manager.find(Node, { where: { workflowId } });
      const edges = await manager.find(Edge, { where: { workflowId } });
      this.structureValidator.validate({ nodes, edges });
      this.keyPathValidator.validate({ nodes, edges });
      this.configValidator.validate({ nodes });
      // An Action alone can be saved while the workflow is being built, but
      // it would run without doing anything.
      if (!nodes.some((node) => node.type === 'reaction')) {
        throw new BadRequestException(
          'A workflow needs at least one REAction to be enabled',
        );
      }
      workflow.enabled = true;
      return manager.save(Workflow, workflow);
    });
  }

  /**
   * Disables a workflow without deleting its configuration.
   */
  async disable(userId: string, workflowId: string): Promise<Workflow> {
    const workflow = await this.findOne(userId, workflowId);

    workflow.enabled = false;

    return this.workflowRepository.save(workflow);
  }

  /**
   * Deletes a workflow owned by the authenticated user.
   *
   * Related nodes and edges are removed through the existing
   * database foreign-key cascade rules.
   */
  async remove(userId: string, workflowId: string): Promise<void> {
    await this.findOne(userId, workflowId);

    await this.workflowRepository.delete({ id: workflowId, userId });
  }

  /**
   * Replaces the nodes and edges of a workflow inside a transaction.
   *
   * Graph structure must be validated before calling this method.
   * The workflow must not have execution history.
   *
   * @param manager - Transaction-scoped entity manager.
   * @param workflowId - Workflow receiving the graph.
   * @param graph - Validated graph.
   */
  private async saveGraph(
    manager: EntityManager,
    workflowId: string,
    graph: WorkflowGraphDto,
  ): Promise<void> {
    const nodeIds = graph.nodes.map((node) => node.id);
    if (nodeIds.length > 0) {
      const existingNodes = await manager.find(Node, {
        where: { id: In(nodeIds) },
      });

      if (existingNodes.some((node) => node.workflowId !== workflowId)) {
        throw new BadRequestException(
          'Node ID already belongs to another workflow',
        );
      }

      await manager.delete(Edge, { workflowId });
      await manager.delete(Node, { workflowId });

      const nodes = graph.nodes.map((node) =>
        manager.create(Node, {
          id: node.id,
          workflowId,
          name: node.name,
          type: node.type,
          service: node.service,
          operation: node.operation,
          config: node.config ?? {},
          position: node.position ?? 0,
        }),
      );

      await manager.save(Node, nodes);

      const edges = graph.edges.map((edge) =>
        manager.create(Edge, {
          workflowId,
          sourceNodeId: edge.sourceNodeId,
          targetNodeId: edge.targetNodeId,
          branch: edge.branch ?? null,
        }),
      );

      await manager.save(Edge, edges);
    }
  }
}
