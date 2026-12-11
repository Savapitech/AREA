import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PollingState } from './entities/polling-state.entity';

export const MAX_SEEN_EVENT_IDS = 1000;

function mergeSeenIds(
  existing: readonly string[],
  incoming: readonly string[],
): string[] {
  const ordered = new Set<string>();

  for (const id of existing) {
    if (id) {
      ordered.add(id);
    }
  }

  for (const id of incoming) {
    if (!id) {
      continue;
    }
    ordered.delete(id);
    ordered.add(id);
  }

  const result = Array.from(ordered);
  if (result.length > MAX_SEEN_EVENT_IDS) {
    return result.slice(result.length - MAX_SEEN_EVENT_IDS);
  }

  return result;
}

@Injectable()
export class PollingStateService {
  constructor(
    @InjectRepository(PollingState)
    private readonly pollingStates: Repository<PollingState>,
  ) {}

  async filterUnseen<T extends { id: string }>(
    nodeId: string,
    events: readonly T[],
    now = new Date(),
  ): Promise<T[]> {
    const state = await this.pollingStates.findOne({
      where: { nodeId },
    });

    if (!state) {
      const initialIds = mergeSeenIds(
        [],
        events.map((event) => event.id),
      );
      await this.pollingStates.save(
        this.pollingStates.create({
          nodeId,
          seenEventIds: initialIds,
          lastPolledAt: now,
        }),
      );
      return [];
    }

    const seen = new Set(state.seenEventIds);
    const batchSeen = new Set<string>();
    const unseen: T[] = [];

    for (const event of events) {
      if (!event.id || seen.has(event.id) || batchSeen.has(event.id)) {
        continue;
      }
      batchSeen.add(event.id);
      unseen.push(event);
    }

    return unseen;
  }

  async markSeen(
    nodeId: string,
    eventIds: readonly string[],
    now = new Date(),
  ): Promise<void> {
    const state = await this.pollingStates.findOne({
      where: { nodeId },
    });

    if (!state) {
      await this.pollingStates.save(
        this.pollingStates.create({
          nodeId,
          seenEventIds: mergeSeenIds([], eventIds),
          lastPolledAt: now,
        }),
      );
      return;
    }

    state.seenEventIds = mergeSeenIds(state.seenEventIds, eventIds);
    state.lastPolledAt = now;
    await this.pollingStates.save(state);
  }
}
