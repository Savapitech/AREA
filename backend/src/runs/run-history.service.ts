import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Node } from '../workflows/entities/node.entity';
import { Run } from '../workflows/entities/run.entity';
import { Workflow } from '../workflows/entities/workflow.entity';
import type {
  ListRunsQueryDto,
  RunDetailDto,
  RunSummaryDto,
} from './dto/run.dto';
import { RunsService } from './runs.service';

const DEFAULT_LIMIT = 20;
/** Runs of one workflow that may wait in the queue after being started by hand. */
export const MAX_QUEUED_BY_HAND = 10;

/**
 * What the runs of a workflow did, for its owner. A workflow of another user
 * is answered like a workflow that does not exist.
 */
@Injectable()
export class RunHistoryService {
  constructor(
    @InjectRepository(Run) private readonly runs: Repository<Run>,
    @InjectRepository(Workflow)
    private readonly workflows: Repository<Workflow>,
    @InjectRepository(Node) private readonly nodes: Repository<Node>,
    private readonly runsService: RunsService,
  ) {}

  /** The runs of a workflow, newest first, a page at a time. */
  async list(
    userId: string,
    workflowId: string,
    { limit = DEFAULT_LIMIT, before }: ListRunsQueryDto,
  ): Promise<RunSummaryDto[]> {
    await this.ownedWorkflow(userId, workflowId);

    const query = this.runs
      .createQueryBuilder('run')
      .where('run.workflow_id = :workflowId', { workflowId })
      .orderBy('run.created_at', 'DESC')
      .addOrderBy('run.id', 'DESC')
      .limit(limit);
    if (before) {
      // Compared in SQL: a JavaScript date would lose the microseconds.
      query.andWhere(
        `(run.created_at, run.id) < (SELECT created_at, id FROM runs WHERE id = :before AND workflow_id = :workflowId)`,
        { before },
      );
    }
    return (await query.getMany()).map(summary);
  }

  /** One run, with the event that started it and its nodes in the order they ran. */
  async detail(
    userId: string,
    workflowId: string,
    runId: string,
  ): Promise<RunDetailDto> {
    const run = await this.runs.findOne({
      where: { id: runId, workflowId, workflow: { userId } },
      relations: { nodeResults: { node: true } },
      order: { nodeResults: { startedAt: 'ASC' } },
    });
    if (!run) throw new NotFoundException('Run not found');

    return Object.assign(summary(run), {
      event: run.event,
      nodes: run.nodeResults.map((result) => ({
        nodeId: result.nodeId,
        name: result.node.name,
        type: result.node.type,
        service: result.node.service,
        operation: result.node.operation,
        status: result.status,
        input: result.input,
        output: result.output,
        error: result.error,
        startedAt: result.startedAt,
        finishedAt: result.finishedAt,
      })),
    });
  }

  /**
   * Starts a run of a workflow whose Action is debug.manual, the only Action
   * no hook detects.
   */
  async startByHand(
    userId: string,
    workflowId: string,
  ): Promise<RunSummaryDto> {
    await this.ownedWorkflow(userId, workflowId);
    const action = await this.nodes.findOne({
      where: { workflowId, type: 'action' },
    });
    if (action?.service !== 'debug' || action.operation !== 'manual') {
      throw new BadRequestException(
        'Only a workflow started by debug.manual can be started by hand',
      );
    }
    // Its REActions may post on third parties: no unbounded burst of runs.
    const queued = await this.runs.count({
      where: { workflowId, status: 'queued' },
    });
    if (queued >= MAX_QUEUED_BY_HAND) {
      throw new HttpException(
        `${MAX_QUEUED_BY_HAND} runs of this workflow are already waiting`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const run = await this.runsService.enqueue(workflowId, {
      firedAt: new Date().toISOString(),
    });
    return summary(run);
  }

  private async ownedWorkflow(userId: string, workflowId: string) {
    const found = await this.workflows.exists({
      where: { id: workflowId, userId },
    });
    if (!found) throw new NotFoundException('Workflow not found');
  }
}

function summary(run: Run): RunSummaryDto {
  return {
    id: run.id,
    status: run.status,
    createdAt: run.createdAt,
    startedAt: run.startedAt,
    finishedAt: run.finishedAt,
  };
}
