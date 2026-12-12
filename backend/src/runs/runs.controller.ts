import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ListRunsQueryDto, RunDetailDto, RunSummaryDto } from './dto/run.dto';
import { RunHistoryService } from './run-history.service';

type AuthenticatedRequest = Request & { user: { id: string } };

/** The runs of a workflow: what each one did. */
@ApiTags('Runs')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('workflows/:workflowId/runs')
export class RunsController {
  constructor(private readonly history: RunHistoryService) {}

  /** Lists the runs of a workflow, newest first. */
  @Get()
  list(
    @Req() request: AuthenticatedRequest,
    @Param('workflowId', ParseUUIDPipe) workflowId: string,
    @Query() query: ListRunsQueryDto,
  ): Promise<RunSummaryDto[]> {
    return this.history.list(request.user.id, workflowId, query);
  }

  /**
   * Starts a run now. Only for a workflow whose Action is debug.manual, at
   * most 10 runs waiting at once.
   */
  @Post()
  start(
    @Req() request: AuthenticatedRequest,
    @Param('workflowId', ParseUUIDPipe) workflowId: string,
  ): Promise<RunSummaryDto> {
    return this.history.startByHand(request.user.id, workflowId);
  }

  /** Shows a run, with what each of its nodes received and returned. */
  @Get(':runId')
  detail(
    @Req() request: AuthenticatedRequest,
    @Param('workflowId', ParseUUIDPipe) workflowId: string,
    @Param('runId', ParseUUIDPipe) runId: string,
  ): Promise<RunDetailDto> {
    return this.history.detail(request.user.id, workflowId, runId);
  }
}
