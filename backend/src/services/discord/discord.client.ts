import { Injectable } from '@nestjs/common';
import { thirdPartyFetch } from '../../common/third-party-fetch';

const DISCORD_API = 'https://discord.com/api/v10';

export interface DiscordMessageItem {
  id: string;
  channelId: string;
  content: string;
  author: string;
  authorId: string;
  authorBot: boolean;
  timestamp: string;
}

export interface DiscordSentMessageResult {
  id: string;
  channelId: string;
  content: string;
  timestamp: string;
}

/** HTTP client for the Discord REST API. */
@Injectable()
export class DiscordClient {
  private async request<T>(
    botToken: string,
    path: string,
    init?: RequestInit,
  ): Promise<T> {
    const headers = new Headers(init?.headers);
    headers.set('Authorization', `Bot ${botToken}`);
    if (!headers.has('User-Agent')) {
      headers.set('User-Agent', 'AREA-App');
    }
    if (!headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    const res = await thirdPartyFetch(`${DISCORD_API}${path}`, {
      ...init,
      headers,
    });

    if (!res.ok) {
      throw new Error(`Discord API error ${res.status}: ${await res.text()}`);
    }

    return res.json() as Promise<T>;
  }

  async getChannelMessages(
    botToken: string,
    channelId: string,
    limit = 50,
  ): Promise<DiscordMessageItem[]> {
    const encodedChannelId = encodeURIComponent(channelId);
    const clampedLimit = Math.min(Math.max(Math.trunc(limit), 1), 100);
    const items = await this.request<any[]>(
      botToken,
      `/channels/${encodedChannelId}/messages?limit=${clampedLimit}`,
    );

    return items.map((msg) => ({
      id: String(msg.id),
      channelId:
        typeof msg.channel_id === 'string' ? msg.channel_id : channelId,
      content: typeof msg.content === 'string' ? msg.content : '',
      author:
        typeof msg.author?.username === 'string' ? msg.author.username : '',
      authorId: typeof msg.author?.id === 'string' ? msg.author.id : '',
      authorBot: Boolean(msg.author?.bot),
      timestamp: typeof msg.timestamp === 'string' ? msg.timestamp : '',
    }));
  }

  async sendMessage(
    botToken: string,
    channelId: string,
    content: string,
  ): Promise<DiscordSentMessageResult> {
    const encodedChannelId = encodeURIComponent(channelId);
    const created = await this.request<any>(
      botToken,
      `/channels/${encodedChannelId}/messages`,
      {
        method: 'POST',
        body: JSON.stringify({ content }),
      },
    );

    return {
      id: String(created.id),
      channelId:
        typeof created.channel_id === 'string' ? created.channel_id : channelId,
      content: typeof created.content === 'string' ? created.content : content,
      timestamp: typeof created.timestamp === 'string' ? created.timestamp : '',
    };
  }
}
