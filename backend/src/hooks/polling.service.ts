import { Injectable, Logger } from '@nestjs/common';
import { NodeRegistry } from '../nodes/node-registry.service';
import { RunsService } from '../runs/runs.service';
import { Node } from '../workflows/entities/node.entity';
import { Workflow } from '../workflows/entities/workflow.entity';
import { PollingStateService } from './polling-state.service';
import type { PolledEvent } from '../nodes/node-type';
import { OAuthReconnectRequiredException } from '../oauth/exceptions/oauth-reconnect-required.exception';

@Injectable()
export class PollingService {
  private readonly logger = new Logger(PollingService.name);

  constructor(
    private readonly nodeRegistry: NodeRegistry,
    private readonly pollingState: PollingStateService,
    private readonly runs: RunsService,
  ) {}

  /**
   * Polls one Action node of an active workflow and enqueues a Run for each new event.
   * Returns the number of runs actually enqueued.
   */
  async pollNode(
    workflow: Workflow,
    actionNode: Node,
    now = new Date(),
  ): Promise<number> {
    const nodeType = this.nodeRegistry.get(
      actionNode.service,
      actionNode.operation,
    );

    if (!nodeType) {
      this.logger.warn(
        `Skipping poll for workflow ${workflow.id} / node ${actionNode.id}: unknown node type ${actionNode.service}.${actionNode.operation}`,
      );
      return 0;
    }

    if (!nodeType.poll) {
      this.logger.debug(
        `Skipping poll for workflow ${workflow.id} / node ${actionNode.id}: ${actionNode.service}.${actionNode.operation} is not pollable`,
      );
      return 0;
    }

    const lastPolledAt = nodeType.pollingOptions?.useLastPolledAt
      ? await this.pollingState.getLastPolledAt(actionNode.id) : null;

    let events: PolledEvent[];

    try {
      events = await nodeType.poll({
        config: actionNode.config,
        userId: workflow.userId,
        ...(nodeType.pollingOptions?.useLastPolledAt
          ? { lastPolledAt, now }
          : {}),
      });
    } catch (error: unknown) {
      if (error instanceof OAuthReconnectRequiredException) {
        this.logger.debug(
          `Skipping poll for workflow ${workflow.id} / node ${actionNode.id}: the connection to ${actionNode.service} must be made again`,
        );
        return 0;
      }
      throw error;
    }

    const unseen = await this.pollingState.filterUnseen(
      actionNode.id,
      events,
      now,
      nodeType.pollingOptions,
    );

    if (unseen.length === 0) {
      await this.pollingState.markSeen(actionNode.id, [], now, nodeType.pollingOptions);
      return 0;
    }

    const enqueuedIds: string[] = [];

    for (const event of unseen) {
      try {
        await this.runs.enqueue(workflow.id, event.payload);
        enqueuedIds.push(event.id);
      } catch (error: unknown) {
        const message =
          error instanceof Error ? error.message : 'Unknown enqueue error';
        this.logger.warn(
          `Failed to enqueue run for workflow ${workflow.id} / node ${actionNode.id} / event ${event.id}: ${message}`,
        );
      }
    }

    const checkpoint = nodeType.pollingOptions?.useLastPolledAt &&
      lastPolledAt && enqueuedIds.length !== unseen.length
        ? lastPolledAt : now;

    await this.pollingState.markSeen(
      actionNode.id,
      enqueuedIds,
      checkpoint,
      nodeType.pollingOptions,
    );
    return enqueuedIds.length;
  }
}
