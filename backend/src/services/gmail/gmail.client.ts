import { Injectable } from '@nestjs/common';
import { thirdPartyFetch } from '../../common/third-party-fetch';

const GMAIL_API = 'https://gmail.googleapis.com/gmail/v1/users/me';

export interface GmailMessageReference {
  id: string;
  threadId: string;
}

export interface GmailMessageList {
  messages?: GmailMessageReference[];
  nextPageToken?: string;
}

export interface GmailHeader {
  name: string;
  value: string;
}

export interface GmailMessagePart {
  filename?: string;
  headers?: GmailHeader[];
  parts?: GmailMessagePart[];
}

export interface GmailMessage {
  id: string;
  threadId: string;
  snippet?: string;
  internalDate?: string;
  labelIds?: string[];
  payload?: GmailMessagePart;
}

@Injectable()
export class GmailClient {
  /**
   * Sends an authenticated request to the Gmail API.
   *
   * @param token - Valid Google OAuth access token.
   * @param path - Gmail API endpoint.
   * @param init - Optional HTTP request configuration.
   * @returns The decoded JSON response.
   */
  private async requestBuilder<T>(token: string, path: string, init?: RequestInit): Promise<T> {
    const headers = new Headers(init?.headers);
    headers.set('Authorization', `Bearer ${token}`);
    headers.set('Accept', 'application/json');
    headers.set('Content-Type', 'application/json');

    const response = await thirdPartyFetch(`${GMAIL_API}${path}`, {
      ...init,
      headers,
      redirect: 'error',
    });

    if (!response.ok) {
      throw new Error(`Gmail API error ${response.status}`);
    }
    return response.json() as Promise<T>;
  }

  /**
   * Lists messages from the authenticated user's inbox.
   *
   * @param token - Valid Google OAuth access token.
   * @param query - Optional Gmail search query.
   * @param pageToken - Optional pagination token.
   * @returns Message references and pagination information.
   */
  async listMsg(token: string, query = '', pageToken?: string): Promise<GmailMessageList> {
    const params = new URLSearchParams({
      maxResults: '50',
      labelIds: 'INBOX',
    });

    if (query.trim()) {
      params.set('q', query.trim());
    }

    if (pageToken) {
      params.set('pageToken', pageToken);
    }

    return this.requestBuilder<GmailMessageList>(token, `/messages?${params.toString()}`);
  }

  /**
   * Retrieves the metadata of a Gmail message.
   *
   * @param token - Valid Google OAuth access token.
   * @param messageId - Unique Gmail message identifier.
   * @returns The message metadata.
   */
  async getMsg(token: string, messageId: string, format: 'metadata' | 'full' = 'metadata' ): Promise<GmailMessage> {
    if (!/^[A-Za-z0-9_-]+$/.test(messageId)) {
      throw new Error('Invalid Gmail message identifier');
    }

    const params = new URLSearchParams({ format });

      if (format == 'metadata') {
      params.append('metadataHeaders', 'From');
      params.append('metadataHeaders', 'To');
      params.append('metadataHeaders', 'Subject');
      params.append('metadataHeaders', 'Date');
    }
    return this.requestBuilder<GmailMessage>(token,
      `/messages/${encodeURIComponent(messageId)}?${params.toString()}`);
  }
}
