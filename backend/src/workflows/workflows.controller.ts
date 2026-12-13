import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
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
import { Workflow } from './entities/workflow.entity';
import { WorkflowsService } from './workflows.service';
import { CreateWorkflowDto } from './dto/create-workflow.dto';
import { UpdateWorkflowDto } from './dto/update-workflow.dto';

/**
 * Express request containing the authenticated AREA user.
 */
type AuthenticatedRequest = Request & {
  user: {
    id: string;
    email: string;
  };
};

const WORKFLOW_ID_PARAM = {
  name: 'id',
  description: 'Identifier of the workflow.',
  format: 'uuid',
  example: 'c2b1e7f4-5d3a-4b8e-a1f6-7e9d0c4b2a35',
};

const INVALID_ID = 'Validation failed (uuid is expected)';

const ApiWorkflowNotFoundResponse = () =>
  ApiErrorResponse(
    HttpStatus.NOT_FOUND,
    'The workflow does not exist or belongs to another user.',
    'Workflow not found',
  );

/**
 * Exposes authenticated workflow management endpoints.
 */
@ApiTags('Workflows')
@ApiBearerAuth()
@ApiJwtUnauthorizedResponse()
@UseGuards(JwtAuthGuard)
@Controller('workflows')
export class WorkflowsController {
  constructor(private readonly workflowsService: WorkflowsService) {}

  /**
   * Creates a workflow.
   *
   * @remarks
   * The graph must have one action, at most one condition with a `true` and a
   * `false` branch, and no cycle. The workflow is created disabled.
   */
  @Post()
  @ApiCreatedResponse({
    type: Workflow,
    description: 'The workflow is created, without its graph in the response.',
  })
  @ApiErrorResponse(
    HttpStatus.BAD_REQUEST,
    'The request body or the graph is invalid.',
    ['name must be longer than or equal to 1 characters'],
    'Workflow must have only one action',
    'Key path references an unknown node: new_issue',
    'Node ID already belongs to another workflow',
  )
  create(@Req() request: AuthenticatedRequest, @Body() dto: CreateWorkflowDto) {
    return this.workflowsService.create(request.user.id, dto);
  }

  /**
   * Lists the workflows of the authenticated user.
   */
  @Get()
  @ApiOkResponse({
    type: [Workflow],
    description: 'The workflows, newest first, without their graphs.',
  })
  findAll(@Req() request: AuthenticatedRequest) {
    return this.workflowsService.findAll(request.user.id);
  }

  /**
   * Updates the name or the graph of a workflow.
   *
   * @remarks
   * Only the fields sent are changed. The graph is replaced as a whole, and
   * only if the workflow is disabled and has never run.
   */
  @Patch(':id')
  @ApiParam(WORKFLOW_ID_PARAM)
  @ApiOkResponse({
    type: Workflow,
    description: 'The workflow is updated, without its graph in the response.',
  })
  @ApiErrorResponse(
    HttpStatus.BAD_REQUEST,
    'The request is invalid, or the graph cannot be replaced.',
    INVALID_ID,
    ['name must be longer than or equal to 1 characters'],
    'Workflow must have only one action',
    'Disable the workflow before modifying its graph',
    'Cannot replace the graph of a workflow with execution history',
    'Node ID already belongs to another workflow',
  )
  @ApiWorkflowNotFoundResponse()
  update(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) workflowId: string,
    @Body() dto: UpdateWorkflowDto,
  ) {
    return this.workflowsService.update(request.user.id, workflowId, dto);
  }

  /**
   * Enables a workflow.
   *
   * @remarks
   * The saved graph is validated again first.
   */
  @Patch(':id/enable')
  @ApiParam(WORKFLOW_ID_PARAM)
  @ApiOkResponse({
    type: Workflow,
    description: 'The workflow is enabled, without its graph in the response.',
  })
  @ApiErrorResponse(
    HttpStatus.BAD_REQUEST,
    'The workflow identifier is not a UUID, or the saved graph is invalid.',
    INVALID_ID,
    'Workflow must contain at least one node.',
  )
  @ApiWorkflowNotFoundResponse()
  enable(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) workflowId: string,
  ) {
    return this.workflowsService.enable(request.user.id, workflowId);
  }

  /**
   * Disables a workflow.
   *
   * @remarks
   * The graph of the workflow is kept.
   */
  @Patch(':id/disable')
  @ApiParam(WORKFLOW_ID_PARAM)
  @ApiOkResponse({
    type: Workflow,
    description: 'The workflow is disabled.',
  })
  @ApiErrorResponse(
    HttpStatus.BAD_REQUEST,
    'The workflow identifier is not a UUID.',
    INVALID_ID,
  )
  @ApiWorkflowNotFoundResponse()
  disable(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) workflowId: string,
  ) {
    return this.workflowsService.disable(request.user.id, workflowId);
  }

  /**
   * Deletes a workflow.
   *
   * @remarks
   * Its graph and its execution history are deleted too.
   */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiParam(WORKFLOW_ID_PARAM)
  @ApiNoContentResponse({ description: 'The workflow is deleted.' })
  @ApiErrorResponse(
    HttpStatus.BAD_REQUEST,
    'The workflow identifier is not a UUID.',
    INVALID_ID,
  )
  @ApiWorkflowNotFoundResponse()
  async remove(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) workflowId: string,
  ): Promise<void> {
    await this.workflowsService.remove(request.user.id, workflowId);
  }

  /**
   * Returns a workflow with its graph.
   */
  @Get(':id')
  @ApiParam(WORKFLOW_ID_PARAM)
  @ApiOkResponse({ type: Workflow, description: 'The workflow.' })
  @ApiErrorResponse(
    HttpStatus.BAD_REQUEST,
    'The workflow identifier is not a UUID.',
    INVALID_ID,
  )
  @ApiWorkflowNotFoundResponse()
  findOne(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) workflowId: string,
  ) {
    return this.workflowsService.findOne(request.user.id, workflowId);
  }
}
