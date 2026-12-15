import { Injectable } from '@nestjs/common';
import { thirdPartyFetch } from '../../common/third-party-fetch';

const TELEGRAM_API = 'https://api.telegram.org';

/**
 * Number of updates read at the end of the queue of the bot. A negative
 * offset reads them without confirming them, so every Action polling the bot
 * sees the same messages: a message is missed only when the bot receives more
 * than this many updates between two polls.
 */
export const UPDATES_WINDOW = 100;

/** How long a read of the updates is shared by the Actions polling the bot. */
const UPDATES_CACHE_MS = 5_000;

export interface TelegramMessageItem {
  id: string;
  chatId: string;
  text: string;
  from: string;
  fromBot: boolean;
  date: string;
}

export interface TelegramSentMessageResult {
  id: string;
  chatId: string;
  text: string;
  date: string;
}

interface TelegramResponse<T> {
  ok: boolean;
  result?: T;
  error_code?: number;
  description?: string;
  parameters?: { retry_after?: number };
}

function describeFailure(
  status: number,
  description: string,
  retryAfter: number | undefined,
): string {
  switch (status) {
    case 401:
    case 404:
      return 'Telegram refused TELEGRAM_BOT_TOKEN';
    case 403:
      return 'The bot cannot write to this chat: it was blocked or is not a member';
    case 409:
      return 'Another program reads the updates of this bot, or a webhook is set';
    case 429:
      return `Telegram rate limit, retry after ${retryAfter ?? '?'} s`;
    default:
      return `Telegram API error ${status}: ${description}`;
  }
}

function toIsoDate(seconds: unknown): string {
  return typeof seconds === 'number'
    ? new Date(seconds * 1000).toISOString()
    : '';
}

function senderName(from: any): string {
  if (typeof from?.username === 'string') {
    return from.username;
  }
  return typeof from?.first_name === 'string' ? from.first_name : '';
}

function messageText(message: any): string {
  if (typeof message?.text === 'string') {
    return message.text;
  }
  return typeof message?.caption === 'string' ? message.caption : '';
}

/**
 * HTTP client for the Telegram Bot API. The token of the bot is part of the
 * URL of every call, so no error built here contains the URL.
 */
@Injectable()
export class TelegramClient {
  private recent?: {
    botToken: string;
    at: number;
    messages: Promise<TelegramMessageItem[]>;
  };

  private async call<T>(
    botToken: string,
    method: string,
    body: Record<string, unknown>,
  ): Promise<T> {
    let res: Response;
    try {
      res = await thirdPartyFetch(`${TELEGRAM_API}/bot${botToken}/${method}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'AREA-App',
        },
        body: JSON.stringify(body),
        redirect: 'error',
      });
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.name : 'unknown error';
      throw new Error(`Telegram API unreachable (${reason})`);
    }

    const data = (await res
      .json()
      .catch(() => null)) as TelegramResponse<T> | null;
    if (!res.ok || !data?.ok || data.result === undefined) {
      throw new Error(
        describeFailure(
          data?.error_code ?? res.status,
          data?.description ?? 'no description',
          data?.parameters?.retry_after,
        ),
      );
    }
    return data.result;
  }

  /**
   * The last text messages received by the bot, in every chat, without
   * confirming them. Calls within a few seconds share one read, so the
   * Actions of one poll do not each call Telegram.
   */
  getRecentMessages(botToken: string): Promise<TelegramMessageItem[]> {
    const now = Date.now();
    if (
      this.recent &&
      this.recent.botToken === botToken &&
      now - this.recent.at < UPDATES_CACHE_MS
    ) {
      return this.recent.messages;
    }

    const messages = this.readUpdates(botToken);
    this.recent = { botToken, at: now, messages };
    messages.catch(() => {
      if (this.recent?.messages === messages) {
        this.recent = undefined;
      }
    });
    return messages;
  }

  private async readUpdates(botToken: string): Promise<TelegramMessageItem[]> {
    const updates = await this.call<any[]>(botToken, 'getUpdates', {
      offset: -UPDATES_WINDOW,
      limit: UPDATES_WINDOW,
      timeout: 0,
      allowed_updates: ['message'],
    });

    return updates
      .map((update) => update?.message)
      .filter((message) => message && messageText(message) !== '')
      .map((message) => ({
        id: String(message.message_id),
        chatId: String(message.chat?.id ?? ''),
        text: messageText(message),
        from: senderName(message.from),
        fromBot: Boolean(message.from?.is_bot),
        date: toIsoDate(message.date),
      }));
  }

  async sendMessage(
    botToken: string,
    chatId: string,
    text: string,
  ): Promise<TelegramSentMessageResult> {
    const sent = await this.call<any>(botToken, 'sendMessage', {
      chat_id: chatId,
      text,
    });

    return {
      id: String(sent.message_id),
      chatId: String(sent.chat?.id ?? chatId),
      text: messageText(sent) || text,
      date: toIsoDate(sent.date),
    };
  }
}
