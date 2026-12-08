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
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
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

/**
 * Exposes authenticated workflow management endpoints.
 */
@ApiTags('Workflows')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('workflows')
export class WorkflowsController {
  constructor(private readonly workflowsService: WorkflowsService) {}

  /**
   * Creates a workflow for the authenticated user.
   */
  @Post()
  create(@Req() request: AuthenticatedRequest, @Body() dto: CreateWorkflowDto) {
    return this.workflowsService.create(request.user.id, dto);
  }

  /**
   * Lists the authenticated user's workflows.
   */
  @Get()
  findAll(@Req() request: AuthenticatedRequest) {
    return this.workflowsService.findAll(request.user.id);
  }

  /**
   * Updates an existing workflow.
   */
  @Patch(':id')
  update(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) workflowId: string,
    @Body() dto: UpdateWorkflowDto,
  ) {
    return this.workflowsService.update(request.user.id, workflowId, dto);
  }

  /**
   * Enables a workflow.
   */
  @Patch(':id/enable')
  enable(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) workflowId: string,
  ) {
    return this.workflowsService.enable(request.user.id, workflowId);
  }

  /**
   * Disables a workflow.
   */
  @Patch(':id/disable')
  disable(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) workflowId: string,
  ) {
    return this.workflowsService.disable(request.user.id, workflowId);
  }

  /**
   * Deletes a workflow owned by the authenticated user.
   */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) workflowId: string,
  ): Promise<void> {
    await this.workflowsService.remove(request.user.id, workflowId);
  }

  /**
   * Retrieves a workflow owned by the authenticated user.
   */
  @Get(':id')
  findOne(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) workflowId: string,
  ) {
    return this.workflowsService.findOne(request.user.id, workflowId);
  }
}
