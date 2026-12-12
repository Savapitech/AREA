import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import type { NodeResultStatus } from '../../workflows/entities/node-result.entity';
import type { RunStatus } from '../../workflows/entities/run.entity';

/** Page of the runs of a workflow, newest first. */
export class ListRunsQueryDto {
  /** Runs to return, 20 by default. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  /** Id of the last run of the previous page: returns the runs older than it. */
  @IsOptional()
  @IsUUID()
  before?: string;
}

/** A run, without what its nodes did. */
export class RunSummaryDto {
  id!: string;
  status!: RunStatus;
  /** When the run was recorded and put in the queue. */
  createdAt!: Date;
  /** When a runner took it, null while it waits in the queue. */
  startedAt!: Date | null;
  finishedAt!: Date | null;
}

/** What one node received and returned in a run. */
export class NodeResultDto {
  nodeId!: string;
  /** Name of the node in the workflow, as in its key paths. */
  name!: string;
  type!: string;
  service!: string;
  operation!: string;
  status!: NodeResultStatus;
  /** The configuration the node ran with, key paths replaced. */
  input!: Record<string, unknown> | null;
  output!: Record<string, unknown> | null;
  error!: string | null;
  startedAt!: Date;
  finishedAt!: Date | null;
}

/** A run with the event that started it and the nodes it executed, in order. */
export class RunDetailDto extends RunSummaryDto {
  /** What the Action detected. */
  event!: Record<string, unknown>;
  /** The executed nodes. A node of the branch not taken is absent. */
  nodes!: NodeResultDto[];
}
