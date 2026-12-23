import { Injectable } from '@nestjs/common';
import { checkParams, type NodeInput, type NodeOutput, type NodeType,
  type PollInput, type PolledEvent, } from '../../nodes/node-type';
import { OAuthConnectionService } from '../../oauth/oauth-connection.service';
import { GoogleCalendarClient, type GoogleCalendarEvent } from './google-calendar.client';

const EVENT_OUTPUT_KEYS = [
  'eventId',
  'title',
  'start',
  'end',
  'created',
  'htmlLink',
];

/**
 * Converts a calendar event into the values exposed to a workflow.
 */
function eventPayload(event: GoogleCalendarEvent): NodeOutput {
  return {
    eventId: event.id,
    title: event.summary ?? '',
    start: event.start?.dateTime ?? event.start?.date ?? '',
    end: event.end?.dateTime ?? event.end?.date ?? '',
    created: event.created ?? '',
    htmlLink: event.htmlLink ?? '',
  };
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function isValidMinutes(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 &&
    value <= 10080;
}

/**
 * Detects calendar events starting within a configurable time window.
 * All-day events are ignored.
 */
@Injectable()
export class GoogleCalendarEventStartingSoonAction implements NodeType {
  readonly service = 'google_calendar';
  readonly operation = 'event_starting_soon';
  readonly kind = 'action';
  readonly description =
    'Fires when a calendar event starts within the configured number of minutes.';

  readonly pollingOptions = {
    triggerOnFirstPoll: true,
    retainEventIds: true,
  };

  readonly params = [
    {
      name: 'minutes',
      type: 'number',
      required: true,
      description: 'Number of minutes before the event starts (1-10080).',
    },
  ] as const;

  readonly outputKeys = EVENT_OUTPUT_KEYS;

  constructor(private readonly calendarClient: GoogleCalendarClient,
    private readonly oauthConnection: OAuthConnectionService,) {}

  validate(config: Record<string, unknown>): string[] {
    const errors = checkParams(this.params, config);
    if (errors.length === 0 && !isValidMinutes(config.minutes)) {
      errors.push('minutes must be an integer between 1 and 10080');
    }
    return errors;
  }

  async execute({ event }: NodeInput): Promise<NodeOutput> {
    return {
      eventId: asString(event?.eventId),
      title: asString(event?.title),
      start: asString(event?.start),
      end: asString(event?.end),
      created: asString(event?.created),
      htmlLink: asString(event?.htmlLink),
    };
  }

  async poll({ config, userId }: PollInput): Promise<PolledEvent[]> {
    const minutes = config.minutes;
    if (!isValidMinutes(minutes)) {
      throw new Error('Invalid calendar minutes');
    }
    const token = await this.oauthConnection.getValidAccessToken(userId,
      'google_calendar',);

    const now = Date.now();
    const deadline = now + minutes * 60_000;
    const events = await this.calendarClient.listEvents(token, {
      timeMin: new Date(now).toISOString(),
      timeMax: new Date(deadline + 1000).toISOString(),
      singleEvents: 'true',
      timeZone: 'UTC',
    });

    const currentTime = Date.now();
    return events.flatMap((event) => {
      const start = event.start?.dateTime;

      if (!event.id || !start || event.status === 'cancelled') {
        return [];
      }

      if (!/(Z|[+-]\d{2}:\d{2})$/.test(start)) {
        return [];
      }

      const startTime = Date.parse(start);

      if (!Number.isFinite(startTime) || startTime <= currentTime ||
        startTime > deadline) {
        return [];
      }

      return [{
        id: event.id,
        payload: eventPayload(event),
      }];
    });
  }
}

/**
 * Detects newly created calendar events.
 * Updates to existing events do not trigger a workflow.
 */
@Injectable()
export class GoogleCalendarEventCreatedAction implements NodeType {
  readonly service = 'google_calendar';
  readonly operation = 'event_created';
  readonly kind = 'action';
  readonly description =
    'Fires when a new event is created in Google Calendar.';

  readonly pollingOptions = {
    useLastPolledAt: true,
    retainEventIds: true,
  };

  readonly params = [] as const;

  readonly outputKeys = EVENT_OUTPUT_KEYS;

  constructor(
    private readonly calendarClient: GoogleCalendarClient,
    private readonly oauthConnection: OAuthConnectionService,
  ) {}

  validate(config: Record<string, unknown>): string[] {
    return checkParams(this.params, config);
  }

  async execute({ event }: NodeInput): Promise<NodeOutput> {
    return {
      eventId: asString(event?.eventId),
      title: asString(event?.title),
      start: asString(event?.start),
      end: asString(event?.end),
      created: asString(event?.created),
      htmlLink: asString(event?.htmlLink),
    };
  }

  async poll({
    userId,
    lastPolledAt,
    now = new Date(),
  }: PollInput): Promise<PolledEvent[]> {
    const token = await this.oauthConnection.getValidAccessToken(
      userId,
      'google_calendar',
    );

    if (!lastPolledAt) {
      return [];
    }

    const events = await this.calendarClient.listEvents(token, {
      updatedMin: new Date(lastPolledAt.getTime() - 1000).toISOString(),
      singleEvents: 'false',
      timeZone: 'UTC',
    });

    return events.flatMap((event) => {
      if (!event.id || !event.created || event.status === 'cancelled') {
        return [];
      }

      if (!/(Z|[+-]\d{2}:\d{2})$/.test(event.created)) {
        return [];
      }

      const createdTime = Date.parse(event.created);

      if (
        !Number.isFinite(createdTime) ||
        createdTime <= lastPolledAt.getTime() ||
        createdTime > now.getTime()
      ) {
        return [];
      }

      return [{
        id: event.id,
        payload: eventPayload(event),
      }];
    });
  }
}
