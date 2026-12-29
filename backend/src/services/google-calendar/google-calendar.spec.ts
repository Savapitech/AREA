import { OAuthConnectionService } from '../../oauth/oauth-connection.service';
import { GoogleCalendarClient } from './google-calendar.client';
import {
  GoogleCalendarEventStartingSoonAction,
  GoogleCalendarEventCreatedAction,
  GoogleCalendarCreateEventReaction,
} from './google-calendar.nodes';
import type { Repository } from 'typeorm';
import type { NodeRegistry } from '../../nodes/node-registry.service';
import type { NodeType } from '../../nodes/node-type';
import type { RunsService } from '../../runs/runs.service';
import type { Node } from '../../workflows/entities/node.entity';
import type { Workflow } from '../../workflows/entities/workflow.entity';
import type { PollingState } from '../../hooks/entities/polling-state.entity';
import { PollingStateService } from '../../hooks/polling-state.service';
import { PollingService } from '../../hooks/polling.service';

const USER_ID = 'user-123';
const TOKEN = 'google-token';
const NOW = new Date('2026-12-24T13:00:00Z');

const EVENT = {
  id: 'event-123',
  summary: 'AREA meeting',
  created: '2026-12-24T12:59:30Z',
  htmlLink: 'https://calendar.google.com/calendar/event?eid=123',
  start: {
    dateTime: '2026-12-24T14:05:00+01:00',
  },
  end: {
    dateTime: '2026-12-24T15:00:00+01:00',
  },
};

describe('GoogleCalendarClient', () => {
  let client: GoogleCalendarClient;
  let fetchSpy: jest.SpiedFunction<typeof fetch>;

  beforeEach(() => {
    client = new GoogleCalendarClient();
    fetchSpy = jest.spyOn(global, 'fetch');
  });

  afterEach(() => {
    fetchSpy.mockRestore();
  });

  it('lists events from the primary calendar', async () => {
    fetchSpy.mockResolvedValueOnce(
      Response.json({ items: [EVENT] }),
    );

    const result = await client.listEvents(TOKEN, {
      singleEvents: 'true',
      timeZone: 'UTC',
    });

    const [input, init] = fetchSpy.mock.calls[0];
    const url = new URL(input instanceof Request ? input.url : input);
    const headers = new Headers(init?.headers);

    expect(url.pathname).toBe('/calendar/v3/calendars/primary/events');
    expect(url.searchParams.get('singleEvents')).toBe('true');
    expect(url.searchParams.get('timeZone')).toBe('UTC');
    expect(headers.get('Authorization')).toBe(`Bearer ${TOKEN}`);
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    expect(result).toEqual([EVENT]);
  });

  it('retrieves every page of events', async () => {
    fetchSpy
      .mockResolvedValueOnce(Response.json({
        items: [EVENT],
        nextPageToken: 'next-page',
      }))
      .mockResolvedValueOnce(Response.json({
        items: [{ ...EVENT, id: 'event-456' }],
      }));

    const result = await client.listEvents(TOKEN);

    const [input] = fetchSpy.mock.calls[1];
    const url = new URL(input instanceof Request ? input.url : input);

    expect(url.searchParams.get('pageToken')).toBe('next-page');
    expect(result).toHaveLength(2);
  });

  it('returns an empty list when no events exist', async () => {
    fetchSpy.mockResolvedValueOnce(Response.json({}));

    await expect(client.listEvents(TOKEN)).resolves.toEqual([]);
  });

  it('creates an event with the original timezone offsets', async () => {
    fetchSpy.mockResolvedValueOnce(Response.json(EVENT));

    const result = await client.createEvent(
      TOKEN,
      EVENT.summary,
      EVENT.start.dateTime,
      EVENT.end.dateTime,
    );

    const [input, init] = fetchSpy.mock.calls[0];
    const url = new URL(input instanceof Request ? input.url : input);
    const headers = new Headers(init?.headers);

    expect(url.pathname).toBe('/calendar/v3/calendars/primary/events');
    expect(init?.method).toBe('POST');
    expect(headers.get('Content-Type')).toBe('application/json');

    expect(JSON.parse(init?.body as string)).toEqual({
      summary: EVENT.summary,
      start: { dateTime: EVENT.start.dateTime },
      end: { dateTime: EVENT.end.dateTime },
    });

    expect(result.id).toBe(EVENT.id);
    expect(result.htmlLink).toBe(EVENT.htmlLink);
  });

  it('rejects unsuccessful API responses', async () => {
    fetchSpy.mockResolvedValueOnce(
      new Response('Sensitive response content', {status: 403}),
    );

    await expect(client.listEvents(TOKEN)).rejects.toThrow(
      'Google Calendar API error 403',
    );
  });

  it('rejects invalid JSON responses', async () => {
    fetchSpy.mockResolvedValueOnce(
      new Response('invalid json'),
    );

    await expect(client.listEvents(TOKEN)).rejects.toThrow(
      'Invalid Google Calendar API response',
    );
  });
});

describe('Google Calendar nodes', () => {
  const calendarClient = {
    listEvents: jest.fn(),
    createEvent: jest.fn(),
  };

  const oauthConnection = {
    getValidAccessToken: jest.fn(),
  };

  let startingSoon: GoogleCalendarEventStartingSoonAction;
  let eventCreated: GoogleCalendarEventCreatedAction;
  let createEvent: GoogleCalendarCreateEventReaction;

  beforeEach(() => {
    jest.resetAllMocks();
    jest.useFakeTimers();
    jest.setSystemTime(NOW);

    oauthConnection.getValidAccessToken.mockResolvedValue(TOKEN);
    calendarClient.listEvents.mockResolvedValue([EVENT]);
    calendarClient.createEvent.mockResolvedValue(EVENT);

    startingSoon = new GoogleCalendarEventStartingSoonAction(
      calendarClient as unknown as GoogleCalendarClient,
      oauthConnection as unknown as OAuthConnectionService,
    );

    eventCreated = new GoogleCalendarEventCreatedAction(
      calendarClient as unknown as GoogleCalendarClient,
      oauthConnection as unknown as OAuthConnectionService,
    );

    createEvent = new GoogleCalendarCreateEventReaction(
      calendarClient as unknown as GoogleCalendarClient,
      oauthConnection as unknown as OAuthConnectionService,
    );
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('Event starting soon', () => {
    it('accepts a valid number of minutes', () => {
      expect(startingSoon.validate({minutes: 10})).toEqual([]);
    });

    it.each([0, -1, 1.5, 10081, '10'])(
      'rejects invalid minutes: %s',
      (minutes) => {
        expect(startingSoon.validate({minutes})).not.toEqual([]);
      },
    );

    it('retrieves the shared Google access token', async () => {
      await startingSoon.poll({
        userId: USER_ID,
        config: {minutes: 10},
      });

      expect(oauthConnection.getValidAccessToken).toHaveBeenCalledWith(
        USER_ID,
        'google_calendar',
      );
    });

    it('detects an event expressed in another timezone', async () => {
      const events = await startingSoon.poll({
        userId: USER_ID,
        config: {minutes: 10},
      });

      expect(events).toHaveLength(1);
      expect(events[0].id).toBe(EVENT.id);
      expect(events[0].payload.title).toBe(EVENT.summary);
    });

    it('rejects events that have already started', async () => {
      calendarClient.listEvents.mockResolvedValue([
        {
          ...EVENT,
          start: {dateTime: '2026-12-24T12:59:00Z'},
        },
        {
          ...EVENT,
          start: {dateTime: NOW.toISOString()},
        },
      ]);

      await expect(startingSoon.poll({
        userId: USER_ID,
        config: {minutes: 10},
      })).resolves.toEqual([]);
    });

    it('rejects events outside the configured window', async () => {
      calendarClient.listEvents.mockResolvedValue([
        {
          ...EVENT,
          start: {dateTime: '2026-12-24T13:11:00Z'},
        },
      ]);

      await expect(startingSoon.poll({
        userId: USER_ID,
        config: {minutes: 10},
      })).resolves.toEqual([]);
    });

    it('accepts an event at the end of the window', async () => {
      calendarClient.listEvents.mockResolvedValue([
        {
          ...EVENT,
          start: {dateTime: '2026-12-24T13:10:00Z'},
        },
      ]);

      const events = await startingSoon.poll({
        userId: USER_ID,
        config: {minutes: 10},
      });

      expect(events).toHaveLength(1);
    });

    it('ignores all-day events', async () => {
      calendarClient.listEvents.mockResolvedValue([
        {
          ...EVENT,
          start: {date: '2026-12-24'},
        },
      ]);

      await expect(startingSoon.poll({
        userId: USER_ID,
        config: {minutes: 10},
      })).resolves.toEqual([]);
    });

    it('ignores cancelled events', async () => {
      calendarClient.listEvents.mockResolvedValue([
        {...EVENT, status: 'cancelled'},
      ]);

      await expect(startingSoon.poll({
        userId: USER_ID,
        config: {minutes: 10},
      })).resolves.toEqual([]);
    });
  });

  describe('Event created', () => {
    it('accepts an empty configuration', () => {
      expect(eventCreated.validate({})).toEqual([]);
    });

    it('starts no run on the first poll', async () => {
      await expect(eventCreated.poll({
        userId: USER_ID,
        config: {},
        lastPolledAt: null,
        now: NOW,
      })).resolves.toEqual([]);

      expect(calendarClient.listEvents).not.toHaveBeenCalled();
    });

    it('detects an event created since the previous poll', async () => {
      const events = await eventCreated.poll({
        userId: USER_ID,
        config: {},
        lastPolledAt: new Date('2026-12-24T12:59:00Z'),
        now: NOW,
      });

      expect(events).toHaveLength(1);
      expect(events[0].id).toBe(EVENT.id);
    });

    it('ignores edits to previously created events', async () => {
      calendarClient.listEvents.mockResolvedValue([
        {
          ...EVENT,
          created: '2026-12-24T10:00:00Z',
          updated: '2026-12-24T12:59:45Z',
        },
      ]);

      await expect(eventCreated.poll({
        userId: USER_ID,
        config: {},
        lastPolledAt: new Date('2026-12-24T12:59:00Z'),
        now: NOW,
      })).resolves.toEqual([]);
    });

    it('accepts newly created all-day events', async () => {
      calendarClient.listEvents.mockResolvedValue([
        {
          ...EVENT,
          start: {date: '2026-12-25'},
          end: {date: '2026-12-26'},
        },
      ]);

      const events = await eventCreated.poll({
        userId: USER_ID,
        config: {},
        lastPolledAt: new Date('2026-12-24T12:59:00Z'),
        now: NOW,
      });

      expect(events[0].payload.start).toBe('2026-12-25');
    });

    it('publishes the declared event output keys', async () => {
      const events = await eventCreated.poll({
        userId: USER_ID,
        config: {},
        lastPolledAt: new Date('2026-12-24T12:59:00Z'),
        now: NOW,
      });

      const result = await eventCreated.execute({
        userId: USER_ID,
        config: {},
        event: events[0].payload,
      });

      expect(Object.keys(result)).toEqual(eventCreated.outputKeys);
    });
  });

  describe('Create event', () => {
    const config = {
      title: EVENT.summary,
      start: EVENT.start.dateTime,
      end: EVENT.end.dateTime,
    };

    it('accepts valid event parameters', () => {
      expect(createEvent.validate(config)).toEqual([]);
    });

    it('accepts key paths in every parameter', () => {
      expect(createEvent.validate({
        title: '{{trigger.title}}',
        start: '{{trigger.start}}',
        end: '{{trigger.end}}',
      })).toEqual([]);
    });

    it('rejects a date without a timezone offset', () => {
      expect(createEvent.validate({
        ...config,
        start: '2026-12-24T14:05:00',
      })).toContain(
        'start must be an ISO 8601 date-time with a timezone offset',
      );
    });

    it('rejects an invalid calendar date', () => {
      expect(createEvent.validate({
        ...config,
        start: '2026-02-30T14:05:00Z',
      })).not.toEqual([]);
    });

    it('rejects an end before the start', () => {
      expect(createEvent.validate({
        ...config,
        end: '2026-12-24T12:00:00Z',
      })).toContain('end must be after start');
    });

    it('compares dates independently of their timezone offsets', () => {
      expect(createEvent.validate({
        title: 'Meeting',
        start: '2026-12-24T14:00:00+01:00',
        end: '2026-12-24T13:30:00Z',
      })).toEqual([]);
    });

    it('creates an event and publishes its identifier and link', async () => {
      const result = await createEvent.execute({
        userId: USER_ID,
        config,
      });

      expect(calendarClient.createEvent).toHaveBeenCalledWith(
        TOKEN,
        config.title,
        config.start,
        config.end,
      );

      expect(result).toEqual({
        eventId: EVENT.id,
        htmlLink: EVENT.htmlLink,
      });
    });

    it('rejects invalid dates at execution time', async () => {
      await expect(createEvent.execute({
        userId: USER_ID,
        config: {
          ...config,
          end: '2026-12-24T12:00:00Z',
        },
      })).rejects.toThrow('Calendar event end must be after start');

      expect(calendarClient.createEvent).not.toHaveBeenCalled();
    });

    it('propagates Google Calendar API errors', async () => {
      calendarClient.createEvent.mockRejectedValue(
        new Error('Google Calendar API error 403'),
      );

      await expect(createEvent.execute({
        userId: USER_ID,
        config,
      })).rejects.toThrow('Google Calendar API error 403');
    });
  });

  describe('Calendar polling integration', () => {
    function makePollingHarness(
      action: NodeType,
      config: Record<string, unknown>,
    ) {
      let state: PollingState | null = null;

      const repository = {
        findOne: jest.fn(async () => state),
        create: jest.fn((data: Partial<PollingState>) => data),
        save: jest.fn(async (value: PollingState) => {
          state = value;
          return value;
        }),
      };

      const registry = {
        get: jest.fn().mockReturnValue(action),
      };

      const runs = {
        enqueue: jest.fn().mockResolvedValue({id: 'run-1'}),
      };

      const pollingState = new PollingStateService(
        repository as unknown as Repository<PollingState>,
      );

      const polling = new PollingService(
        registry as unknown as NodeRegistry,
        pollingState,
        runs as unknown as RunsService,
      );

      const workflow = {
        id: 'workflow-1',
        userId: USER_ID,
      } as Workflow;

      const node = {
        id: 'node-1',
        service: action.service,
        operation: action.operation,
        config,
      } as Node;

      return {
        poll: (now: Date) => polling.pollNode(workflow, node, now),
        runs,
      };
    }

    it('triggers an upcoming event once across consecutive polls', async () => {
      const harness = makePollingHarness(startingSoon, {minutes: 10});

      expect(await harness.poll(NOW)).toBe(1);

      const next = new Date('2026-12-24T13:01:00Z');
      jest.setSystemTime(next);

      expect(await harness.poll(next)).toBe(0);
      expect(harness.runs.enqueue).toHaveBeenCalledTimes(1);
    });

    it('does not enqueue anything on the first event-created poll', async () => {
      const harness = makePollingHarness(eventCreated, {});

      expect(await harness.poll(NOW)).toBe(0);
      expect(harness.runs.enqueue).not.toHaveBeenCalled();
    });

    it('enqueues a newly created event only once', async () => {
      const harness = makePollingHarness(eventCreated, {});

      await harness.poll(new Date('2026-12-24T12:59:00Z'));

      expect(await harness.poll(NOW)).toBe(1);

      const next = new Date('2026-12-24T13:01:00Z');

      expect(await harness.poll(next)).toBe(0);
      expect(harness.runs.enqueue).toHaveBeenCalledTimes(1);
    });

    it('retries an event when enqueueing previously failed', async () => {
      const harness = makePollingHarness(eventCreated, {});

      await harness.poll(new Date('2026-12-24T12:59:00Z'));

      harness.runs.enqueue.mockRejectedValueOnce(
        new Error('Temporary database error'),
      );

      expect(await harness.poll(NOW)).toBe(0);

      expect(await harness.poll(
        new Date('2026-12-24T13:01:00Z'),
      )).toBe(1);

      expect(harness.runs.enqueue).toHaveBeenCalledTimes(2);
    });
  });
});
