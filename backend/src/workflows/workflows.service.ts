import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { Workflow } from './entities/workflow.entity';
import { CreateWorkflowDto } from './dto/create-workflow.dto';
import { UpdateWorkflowDto } from './dto/update-workflow.dto';

/**
 * Manages workflows owned by AREA users.
 *
 * Every operation is scoped to the authenticated user to prevent
 * unauthorized access to other users' workflows.
 */
@Injectable()
export class WorkflowsService {
  constructor(@InjectRepository(Workflow)
              private readonly workflowRepository: Repository<Workflow>,
  ) {}
  /**
   * Creates a disabled workflow owned by the authenticated user.
   *
   * The workflow graph will be added through the validation layer
   * implemented in the following issues.
   */
  async create(userId: string, dto: CreateWorkflowDto,): Promise<Workflow> {
    const workflow = this.workflowRepository.create({
      userId,
      name: dto.name,
      enabled: false,
    });

    return this.workflowRepository.save(workflow);
  }

  /**
   * Returns all workflows belonging to an AREA user.
   */
  async findAll(userId: string): Promise<Workflow[]> {
    return this.workflowRepository.find({
      where: { userId}, order: {created_at: 'DESC'},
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
      where: {userId, id: workflowId,},
    });

    if (!workflow) {
      throw new NotFoundException('Workflow not found');
    }

    return workflow;
  }

  /**
   * Updates the metadata of an existing workflow.
   */
  async update(userId: string, workflowId: string, dto: UpdateWorkflowDto,)
    : Promise<Workflow> {
    const workflow = await this.findOne(userId, workflowId);

    if (dto.name !== undefined) {
      workflow.name = dto.name;
    }

    return this.workflowRepository.save(workflow);
  }

  /**
   * Enables a workflow.
   *
   * Until graph persistence and validation are implemented,
   * workflows without nodes cannot be enabled.
   */
  async enable(userId: string, workflowId: string): Promise<Workflow> {
    const workflow = await this.workflowRepository.findOne({
      where: {id: workflowId, userId,},
    });

    if (!workflow) {
      throw new NotFoundException('Workflow not found');
    }

    if (!workflow.nodes?.length) {
      throw new BadRequestException('Cannot enable a workflow without nodes',);
    }

    workflow.enabled = true;
    return this.workflowRepository.save(workflow);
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
}
