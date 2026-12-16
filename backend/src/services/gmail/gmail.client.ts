import { Injectable } from '@nestjs/common';
import { thirdPartyFetch } from '../../common/third-party-fetch';
import * as nodemailer from 'nodemailer';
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

export interface GmailLabel {
  id: string;
  name: string;
  type: 'system' | 'user';
}

@Injectable()
export class GmailClient {

  private readonly mailComposer = nodemailer.createTransport({
    streamTransport: true,
    buffer: true,
    newline: 'windows',
  });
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

  /**
   * Sends a plain-text email through the authenticated Gmail account.
   *
   * @param token - Valid Google OAuth access token.
   * @param recipient - Recipient email address.
   * @param subject - Email subject.
   * @param body - Email content.
   * @returns The sent Gmail message.
   */
  async sendMsg(
    token: string,
    recipient: string,
    subject: string,
    body: string,
  ): Promise<GmailMessage> {
    const profile = await this.requestBuilder<{ emailAddress: string }>(
      token,
      '/profile',
    );

    const result = await this.mailComposer.sendMail({
      from: profile.emailAddress,
      to: recipient,
      subject,
      text: body,
    });

    const message: unknown = result.message;

    if (!Buffer.isBuffer(message)) {
      throw new Error('Failed to compose Gmail message');
    }

    return this.requestBuilder<GmailMessage>(token, '/messages/send', {
      method: 'POST',
      body: JSON.stringify({
        raw: message.toString('base64url'),
      }),
    });
  }

  /**
   * Lists the labels available in the connected Gmail account.
   *
   * @param token - Valid Google OAuth access token.
   * @returns The available Gmail labels.
   */
  async listLabels(token: string): Promise<GmailLabel[]> {
    const result = await this.requestBuilder<{ labels?: GmailLabel[] }>(
      token,
      '/labels',
    );

    return result.labels ?? [];
  }

  /**
   * Adds or removes labels from a Gmail message.
   *
   * @param token - Valid Google OAuth access token.
   * @param messageId - Unique Gmail message identifier.
   * @param addLabelIds - Labels to add.
   * @param removeLabelIds - Labels to remove.
   * @returns The modified Gmail message.
   */
  async modifyMsg(
    token: string,
    messageId: string,
    addLabelIds: string[],
    removeLabelIds: string[],
  ): Promise<GmailMessage> {
    if (!/^[A-Za-z0-9_-]+$/.test(messageId)) {
      throw new Error('Invalid Gmail message identifier');
    }

    return this.requestBuilder<GmailMessage>(
      token,
      `/messages/${encodeURIComponent(messageId)}/modify`,
      {
        method: 'POST',
        body: JSON.stringify({
          addLabelIds,
          removeLabelIds,
        }),
      },
    );
  }

  /**
   * Adds an existing user-defined label to a Gmail message.
   *
   * @param token - Valid Google OAuth access token.
   * @param messageId - Unique Gmail message identifier.
   * @param labelName - Name of the label to add.
   * @returns The modified Gmail message.
   */
  async labelMsg(
    token: string,
    messageId: string,
    labelName: string,
  ): Promise<GmailMessage> {
    const labels = await this.listLabels(token);

    const label = labels.find(
      (item) => item.name === labelName && item.type === 'user',
    );

    if (!label) {
      throw new Error('Gmail label not found');
    }

    return this.modifyMsg(token, messageId, [label.id], []);
  }
}
