import type { Repository } from 'typeorm';
import type { PollingState } from './entities/polling-state.entity';
import {
  MAX_SEEN_EVENT_IDS,
  PollingStateService,
} from './polling-state.service';

describe('PollingStateService', () => {
  let repo: {
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
  };
  let service: PollingStateService;

  beforeEach(() => {
    repo = {
      findOne: jest.fn().mockResolvedValue(null),
      create: jest.fn((data: Partial<PollingState>) => ({ ...data })),
      save: jest.fn(async (entity: PollingState) => entity),
    };

    service = new PollingStateService(
      repo as unknown as Repository<PollingState>,
    );
  });

  it('baselines existing events on first poll and returns an empty list', async () => {
    const now = new Date('2026-12-10T21:00:00Z');
    const events = [
      { id: 'evt-1', title: 'Old issue 1' },
      { id: 'evt-2', title: 'Old issue 2' },
    ];

    const unseen = await service.filterUnseen('node-1', events, now);

    expect(unseen).toEqual([]);
    expect(repo.save).toHaveBeenCalledWith({
      nodeId: 'node-1',
      seenEventIds: ['evt-1', 'evt-2'],
      lastPolledAt: now,
    });
  });

  it('initializes an empty polling state on first poll when there are no events', async () => {
    const now = new Date('2026-12-10T21:00:00Z');

    const unseen = await service.filterUnseen('node-1', [], now);

    expect(unseen).toEqual([]);
    expect(repo.save).toHaveBeenCalledWith({
      nodeId: 'node-1',
      seenEventIds: [],
      lastPolledAt: now,
    });
  });

  it('returns only unseen events and deduplicates duplicate ids within the same batch', async () => {
    repo.findOne.mockResolvedValue({
      nodeId: 'node-1',
      seenEventIds: ['evt-1', 'evt-2'],
      lastPolledAt: new Date('2026-12-10T20:59:00Z'),
    });

    const events = [
      { id: 'evt-1', title: 'Already seen' },
      { id: 'evt-3', title: 'New event 1' },
      { id: 'evt-3', title: 'Duplicate in batch' },
      { id: 'evt-4', title: 'New event 2' },
    ];

    const unseen = await service.filterUnseen('node-1', events);

    expect(unseen).toEqual([
      { id: 'evt-3', title: 'New event 1' },
      { id: 'evt-4', title: 'New event 2' },
    ]);
    expect(repo.save).not.toHaveBeenCalled();
  });

  it('merges new event ids and updates lastPolledAt in markSeen', async () => {
    const existing: Partial<PollingState> = {
      nodeId: 'node-1',
      seenEventIds: ['evt-1', 'evt-2'],
      lastPolledAt: new Date('2026-12-10T20:59:00Z'),
    };
    repo.findOne.mockResolvedValue(existing);
    const now = new Date('2026-12-10T21:01:00Z');

    await service.markSeen('node-1', ['evt-2', 'evt-3'], now);

    expect(repo.save).toHaveBeenCalledWith({
      nodeId: 'node-1',
      seenEventIds: ['evt-1', 'evt-2', 'evt-3'],
      lastPolledAt: now,
    });
  });

  it('creates a polling state in markSeen if none exists yet', async () => {
    const now = new Date('2026-12-10T21:01:00Z');

    await service.markSeen('node-1', ['evt-1', 'evt-1', 'evt-2'], now);

    expect(repo.save).toHaveBeenCalledWith({
      nodeId: 'node-1',
      seenEventIds: ['evt-1', 'evt-2'],
      lastPolledAt: now,
    });
  });

  it('caps stored seenEventIds to MAX_SEEN_EVENT_IDS keeping the most recent ids', async () => {
    const existingIds = Array.from(
      { length: MAX_SEEN_EVENT_IDS },
      (_, i) => `evt-${i}`,
    );
    repo.findOne.mockResolvedValue({
      nodeId: 'node-1',
      seenEventIds: existingIds,
      lastPolledAt: new Date('2026-12-10T20:59:00Z'),
    });
    const now = new Date('2026-12-10T21:02:00Z');

    await service.markSeen('node-1', ['evt-new-1', 'evt-new-2'], now);

    const saved = repo.save.mock.calls[0][0] as PollingState;
    expect(saved.seenEventIds).toHaveLength(MAX_SEEN_EVENT_IDS);
    expect(saved.seenEventIds[0]).toBe('evt-2');
    expect(saved.seenEventIds.slice(-2)).toEqual(['evt-new-1', 'evt-new-2']);
    expect(saved.lastPolledAt).toEqual(now);
  });

  it('allows events to trigger on the first poll when configured', async () => {
    const events = [{id: 'event-1'}];

    const unseen = await service.filterUnseen(
      'node-1',
      events,
      new Date('2026-12-24T13:00:00Z'),
      {triggerOnFirstPoll: true},
    );

    expect(unseen).toEqual(events);
  });

  it('retains all event identifiers when configured', async () => {
    const existingIds = Array.from(
      {length: MAX_SEEN_EVENT_IDS},
      (_, i) => `event-${i}`,
    );

    repo.findOne.mockResolvedValue({
      nodeId: 'node-1',
      seenEventIds: existingIds,
      lastPolledAt: new Date('2026-12-24T13:00:00Z'),
    });

    await service.markSeen(
      'node-1',
      ['new-event'],
      new Date('2026-12-24T13:01:00Z'),
      {retainEventIds: true},
    );

    expect(repo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        seenEventIds: [...existingIds, 'new-event'],
      }),
    );
  });
});
