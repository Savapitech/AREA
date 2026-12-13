import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import type { NodeResultStatus } from '../../workflows/entities/node-result.entity';
import type { RunStatus } from '../../workflows/entities/run.entity';

/** Page of the runs of a workflow, newest first. */
export class ListRunsQueryDto {
  /**
   * Runs to return, 20 by default.
   * @example 20
   */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  /**
   * Id of the last run of the previous page: returns the runs older than it.
   * @example "9b2e4c1a-7f3d-4e8b-a6c5-1d0f8e2b3a47"
   */
  @IsOptional()
  @IsUUID()
  before?: string;
}

/** A run, without what its nodes did. */
export class RunSummaryDto {
  /**
   * Identifier of the run.
   * @example "9b2e4c1a-7f3d-4e8b-a6c5-1d0f8e2b3a47"
   */
  id!: string;

  /**
   * Queued until a runner takes it, then running, then succeeded or failed.
   * @example "succeeded"
   */
  status!: RunStatus;

  /**
   * When the run was recorded and put in the queue.
   * @example "2026-12-12T15:40:21.010Z"
   */
  createdAt!: Date;

  /**
   * When a runner took it, null while it waits in the queue.
   * @example "2026-12-12T15:40:21.350Z"
   */
  startedAt!: Date | null;

  /**
   * When it succeeded or failed, null before.
   * @example "2026-12-12T15:40:21.398Z"
   */
  finishedAt!: Date | null;
}

/** What one node received and returned in a run. */
export class NodeResultDto {
  /**
   * Identifier of the node.
   * @example "3d1f0c9e-8a57-4c1b-9c39-5a2d7a0e6b11"
   */
  nodeId!: string;

  /**
   * Name of the node in the workflow, as in its key paths.
   * @example "new_issue"
   */
  name!: string;

  /**
   * Role of the node: action, condition or reaction.
   * @example "action"
   */
  type!: string;

  /**
   * Service of the node, as listed in `GET /about.json`.
   * @example "github"
   */
  service!: string;

  /**
   * Operation of the service, as listed in `GET /about.json`.
   * @example "issue_opened"
   */
  operation!: string;

  /**
   * Running until the node returns, then succeeded or failed.
   * @example "succeeded"
   */
  status!: NodeResultStatus;

  /** The configuration the node ran with, key paths replaced. */
  input!: Record<string, unknown> | null;

  /** What the node returned, null if it failed. */
  output!: Record<string, unknown> | null;

  /**
   * Why the node failed, null if it did not.
   * @example "No value for key path(s): new_issue.title"
   */
  error!: string | null;

  /**
   * When the node started, again if a runner died while it ran.
   * @example "2026-12-12T15:40:21.352Z"
   */
  startedAt!: Date;

  /**
   * When the node returned or failed, null while it runs.
   * @example "2026-12-12T15:40:21.360Z"
   */
  finishedAt!: Date | null;
}

/** A run with the event that started it and the nodes it executed, in order. */
export class RunDetailDto extends RunSummaryDto {
  /** What the Action detected. */
  event!: Record<string, unknown>;

  /** The executed nodes, in order. A node of the branch not taken is absent. */
  nodes!: NodeResultDto[];
}
