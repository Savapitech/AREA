import {
  Controller,
  Get,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  ApiErrorResponse,
  ApiJwtUnauthorizedResponse,
} from '../openapi/api-error-response.decorator';
import { ListRunsQueryDto, RunDetailDto, RunSummaryDto } from './dto/run.dto';
import { MAX_QUEUED_BY_HAND, RunHistoryService } from './run-history.service';

type AuthenticatedRequest = Request & { user: { id: string } };

const INVALID_ID = 'Validation failed (uuid is expected)';

const WORKFLOW_ID_PARAM = {
  name: 'workflowId',
  description: 'Identifier of the workflow.',
  format: 'uuid',
  example: 'c2b1e7f4-5d3a-4b8e-a1f6-7e9d0c4b2a35',
};

const ApiWorkflowNotFoundResponse = () =>
  ApiErrorResponse(
    HttpStatus.NOT_FOUND,
    'The workflow does not exist or belongs to another user.',
    'Workflow not found',
  );

/** The runs of a workflow: what each one did. */
@ApiTags('Runs')
@ApiBearerAuth()
@ApiJwtUnauthorizedResponse()
@ApiParam(WORKFLOW_ID_PARAM)
@UseGuards(JwtAuthGuard)
@Controller('workflows/:workflowId/runs')
export class RunsController {
  constructor(private readonly history: RunHistoryService) {}

  /**
   * Lists the runs of a workflow, newest first.
   *
   * @remarks
   * To get the next page, send the id of the last run received as `before`.
   * An empty list means there is no older run.
   */
  @Get()
  @ApiOkResponse({
    type: [RunSummaryDto],
    description: 'A page of runs, newest first.',
  })
  @ApiErrorResponse(
    HttpStatus.BAD_REQUEST,
    'The workflow id, `limit` or `before` is invalid.',
    INVALID_ID,
    ['limit must not be greater than 100'],
    ['before must be a UUID'],
  )
  @ApiWorkflowNotFoundResponse()
  list(
    @Req() request: AuthenticatedRequest,
    @Param('workflowId', ParseUUIDPipe) workflowId: string,
    @Query() query: ListRunsQueryDto,
  ): Promise<RunSummaryDto[]> {
    return this.history.list(request.user.id, workflowId, query);
  }

  /**
   * Starts a run of a workflow now.
   *
   * @remarks
   * Only for an enabled workflow whose Action is `debug.manual`, the only
   * Action no hook detects. At most 10 runs of a workflow may wait at once.
   */
  @Post()
  @ApiCreatedResponse({
    type: RunSummaryDto,
    description: 'The run is queued.',
  })
  @ApiErrorResponse(
    HttpStatus.BAD_REQUEST,
    'The workflow id is invalid, or the workflow is not started by hand.',
    INVALID_ID,
    'Only a workflow started by debug.manual can be started by hand',
  )
  @ApiErrorResponse(
    HttpStatus.NOT_FOUND,
    'The workflow does not exist, belongs to another user, or is disabled.',
    'Workflow not found',
    'Workflow c2b1e7f4-5d3a-4b8e-a1f6-7e9d0c4b2a35 not found or disabled',
  )
  @ApiErrorResponse(
    HttpStatus.TOO_MANY_REQUESTS,
    'Too many runs of this workflow wait in the queue.',
    `${MAX_QUEUED_BY_HAND} runs of this workflow are already waiting`,
  )
  start(
    @Req() request: AuthenticatedRequest,
    @Param('workflowId', ParseUUIDPipe) workflowId: string,
  ): Promise<RunSummaryDto> {
    return this.history.startByHand(request.user.id, workflowId);
  }

  /**
   * Shows a run, with what each of its nodes received and returned.
   *
   * @remarks
   * The nodes are in the order they ran. A node of the branch not taken is
   * absent, and a run still running shows the nodes run so far.
   */
  @Get(':runId')
  @ApiParam({
    name: 'runId',
    description: 'Identifier of the run.',
    format: 'uuid',
    example: '9b2e4c1a-7f3d-4e8b-a6c5-1d0f8e2b3a47',
  })
  @ApiOkResponse({
    type: RunDetailDto,
    description: 'The run and its nodes.',
  })
  @ApiErrorResponse(
    HttpStatus.BAD_REQUEST,
    'The workflow id or the run id is invalid.',
    INVALID_ID,
  )
  @ApiErrorResponse(
    HttpStatus.NOT_FOUND,
    'The run does not exist in this workflow of the user.',
    'Run not found',
  )
  detail(
    @Req() request: AuthenticatedRequest,
    @Param('workflowId', ParseUUIDPipe) workflowId: string,
    @Param('runId', ParseUUIDPipe) runId: string,
  ): Promise<RunDetailDto> {
    return this.history.detail(request.user.id, workflowId, runId);
  }
}
