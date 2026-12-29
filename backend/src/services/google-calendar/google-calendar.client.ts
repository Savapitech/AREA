import { BadGatewayException, Injectable } from '@nestjs/common';
import { thirdPartyFetch } from '../../common/third-party-fetch';

const CALENDAR_API_URL = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';

export interface GoogleCalendarEventDate {
  dateTime?: string;
  date?: string;
}

export interface GoogleCalendarEvent {
  id: string;
  summary?: string;
  status?: string;
  created?: string;
  updated?: string;
  htmlLink?: string;
  start?: GoogleCalendarEventDate;
  end?: GoogleCalendarEventDate;
}

interface GoogleCalendarEventList {
  items?: GoogleCalendarEvent[];
  nextPageToken?: string;
}

/**
 * Provides access to the user's primary Google Calendar.
 */
@Injectable()
export class GoogleCalendarClient {
  /**
   * Lists calendar events matching the requested filters.
   * Retrieves every page of results.
   */
  async listEvents(token: string, query: Record<string, string> = {},): Promise<GoogleCalendarEvent[]> {
    const url = new URL(CALENDAR_API_URL);
    url.searchParams.set('maxResults', '250');
    url.searchParams.set('showDeleted', 'false');
    for (const [key, value] of Object.entries(query)) {
      url.searchParams.set(key, value);
    }
    const events: GoogleCalendarEvent[] = [];
    let pageToken: string | undefined;
    do {
      if (pageToken) {
        url.searchParams.set('pageToken', pageToken);
      }
      const result = await this.request<GoogleCalendarEventList>(
        token,
        url,
      );
      events.push(...(result.items ?? []));
      pageToken = result.nextPageToken;
    } while (pageToken);
    return events;
  }

  /**
   * Creates an event with explicit date and time offsets.
   */
  async createEvent(token: string, title: string, start: string,
                    end: string,): Promise<GoogleCalendarEvent> {
    return this.request<GoogleCalendarEvent>(token, new URL(CALENDAR_API_URL),
      {
        method: 'POST',
        headers: {'Content-Type': 'application/json',},
        body: JSON.stringify({
          summary: title,
          start: { dateTime: start },
          end: { dateTime: end },
        }),
      },
    );
  }

  /**
   * Sends an authenticated request to the Google Calendar API.
   * Never exposes access tokens or provider error response contents.
   */
  private async request<T>(token: string, url: URL, init: RequestInit = {},): Promise<T> {
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${token}`);
    headers.set('Accept', 'application/json');
    const response = await thirdPartyFetch(url.toString(), {
      ...init,
      headers,
      redirect: 'error',
    });

    if (!response.ok) {
      throw new BadGatewayException(
        `Google Calendar API error ${response.status}`,
      );
    }

    try {
      return (await response.json()) as T;
    } catch {
      throw new BadGatewayException(
        'Invalid Google Calendar API response',
      );
    }
  }
}
