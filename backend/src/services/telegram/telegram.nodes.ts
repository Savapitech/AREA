import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  checkParams,
  type NodeInput,
  type NodeOutput,
  type NodeType,
  type PollInput,
  type PolledEvent,
} from '../../nodes/node-type';
import { TelegramClient } from './telegram.client';

/** A user, a group or a channel: a number, negative for groups and channels. */
const CHAT_ID_PATTERN = /^-?\d{1,20}$/;
const MAX_MESSAGE_LENGTH = 4096;

const CHAT_PARAM = {
  name: 'chatId',
  type: 'string',
  required: true,
  description:
    'Telegram chat ID: a number, negative for a group. The bot must be in the chat.',
} as const;

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function checkChatId(
  config: Record<string, unknown>,
  allowKeyPaths: boolean,
): string[] {
  const chatId = config.chatId;
  if (typeof chatId !== 'string' || chatId === '') {
    return [];
  }
  if (allowKeyPaths && chatId.includes('{{')) {
    return [];
  }
  return CHAT_ID_PATTERN.test(chatId.trim())
    ? []
    : ['chatId must be a Telegram chat ID (a number)'];
}

function assertSafeChatId(chatId: string): void {
  if (!CHAT_ID_PATTERN.test(chatId)) {
    throw new Error('Invalid Telegram chat ID');
  }
}

function getRequiredBotToken(config: ConfigService): string {
  const token = config.get<string>('TELEGRAM_BOT_TOKEN')?.trim();
  if (!token) {
    throw new Error('TELEGRAM_BOT_TOKEN is not configured');
  }
  return token;
}

/** Fires when the bot receives a message in a Telegram chat. */
@Injectable()
export class TelegramMessageReceivedAction implements NodeType {
  readonly service = 'telegram';
  readonly operation = 'message_received';
  readonly kind = 'action';
  readonly description =
    'Fires when the bot receives a message in a Telegram chat.';
  readonly params = [
    CHAT_PARAM,
    {
      name: 'keyword',
      type: 'string',
      required: false,
      description:
        'Only the messages containing this text (case-insensitive). Empty: every message.',
    },
  ] as const;
  readonly outputKeys = ['id', 'text', 'from', 'chatId', 'date'];

  constructor(
    private readonly telegramClient: TelegramClient,
    private readonly config: ConfigService,
  ) {}

  validate(config: Record<string, unknown>): string[] {
    return [...checkParams(this.params, config), ...checkChatId(config, false)];
  }

  async execute({ event }: NodeInput): Promise<NodeOutput> {
    return {
      id: asString(event?.id),
      text: asString(event?.text),
      from: asString(event?.from),
      chatId: asString(event?.chatId),
      date: asString(event?.date),
    };
  }

  async poll({ config }: PollInput): Promise<PolledEvent[]> {
    const chatId = asString(config.chatId).trim();
    const keyword = asString(config.keyword).trim().toLowerCase();

    assertSafeChatId(chatId);
    const botToken = getRequiredBotToken(this.config);
    const messages = await this.telegramClient.getRecentMessages(botToken);

    return messages
      .filter(
        (msg) =>
          msg.chatId === chatId &&
          !msg.fromBot &&
          msg.text.toLowerCase().includes(keyword),
      )
      .map((msg) => ({
        id: `${msg.chatId}:${msg.id}`,
        payload: {
          id: msg.id,
          text: msg.text,
          from: msg.from,
          chatId: msg.chatId,
          date: msg.date,
        },
      }));
  }
}

/** Sends a message to a Telegram chat. */
@Injectable()
export class TelegramSendMessageReaction implements NodeType {
  readonly service = 'telegram';
  readonly operation = 'send_message';
  readonly kind = 'reaction';
  readonly description = 'Sends a text message to a Telegram chat.';
  readonly params = [
    CHAT_PARAM,
    {
      name: 'text',
      type: 'string',
      required: true,
      description: `Message text, sent as is (at most ${MAX_MESSAGE_LENGTH} characters).`,
    },
  ] as const;
  readonly outputKeys = ['id', 'text', 'chatId', 'date'];

  constructor(
    private readonly telegramClient: TelegramClient,
    private readonly config: ConfigService,
  ) {}

  validate(config: Record<string, unknown>): string[] {
    const errors = [
      ...checkParams(this.params, config),
      ...checkChatId(config, true),
    ];

    if (typeof config.text === 'string' && config.text !== '') {
      if (config.text.trim() === '') {
        errors.push('text must not be blank');
      } else if (
        !config.text.includes('{{') &&
        config.text.length > MAX_MESSAGE_LENGTH
      ) {
        errors.push(`text must be at most ${MAX_MESSAGE_LENGTH} characters`);
      }
    }
    return errors;
  }

  async execute({ config }: NodeInput): Promise<NodeOutput> {
    const chatId = asString(config.chatId).trim();
    const text = asString(config.text);

    assertSafeChatId(chatId);
    if (!text.trim()) {
      throw new Error('Message text is required');
    }
    if (text.length > MAX_MESSAGE_LENGTH) {
      throw new Error(
        `Message text must be at most ${MAX_MESSAGE_LENGTH} characters`,
      );
    }

    const botToken = getRequiredBotToken(this.config);
    const sent = await this.telegramClient.sendMessage(botToken, chatId, text);

    return {
      id: sent.id,
      text: sent.text,
      chatId: sent.chatId,
      date: sent.date,
    };
  }
}
