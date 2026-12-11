import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  checkParams,
  type NodeInput,
  type NodeOutput,
  type NodeType,
  type ParamSpec,
  type PollInput,
  type PolledEvent,
} from '../../nodes/node-type';
import { DiscordClient } from './discord.client';

const SNOWFLAKE_PATTERN = /^\d{17,20}$/;
const MAX_MESSAGE_LENGTH = 2000;

const CHANNEL_PARAM = {
  name: 'channelId',
  type: 'string',
  required: true,
  description: 'Discord channel ID (snowflake).',
} as const;

function isValidChannelId(channelId: string): boolean {
  return SNOWFLAKE_PATTERN.test(channelId);
}

function validateChannelConfig(
  params: readonly ParamSpec[],
  config: Record<string, unknown>,
  allowKeyPaths = false,
): string[] {
  const errors = checkParams(params, config);

  if (typeof config.channelId === 'string' && config.channelId !== '') {
    const skipChannelCheck = allowKeyPaths && config.channelId.includes('{{');
    if (!skipChannelCheck && !isValidChannelId(config.channelId.trim())) {
      errors.push('channelId must be a valid Discord channel ID');
    }
  }

  return errors;
}

function assertSafeChannelId(channelId: string): void {
  if (!isValidChannelId(channelId)) {
    throw new Error('Invalid Discord channel ID');
  }
}

function getRequiredBotToken(config: ConfigService): string {
  const token = config.get<string>('DISCORD_BOT_TOKEN')?.trim();
  if (!token) {
    throw new Error('DISCORD_BOT_TOKEN is not configured');
  }
  return token;
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** Fires when a message containing a keyword is posted in a Discord channel. */
@Injectable()
export class DiscordMessageKeywordAction implements NodeType {
  readonly service = 'discord';
  readonly operation = 'message_with_keyword';
  readonly kind = 'action';
  readonly description =
    'Fires when a message containing a keyword is posted in a Discord channel.';
  readonly params = [
    CHANNEL_PARAM,
    {
      name: 'keyword',
      type: 'string',
      required: true,
      description: 'Keyword to match in messages (case-insensitive).',
    },
  ] as const;
  readonly outputKeys = ['id', 'content', 'author', 'channelId', 'timestamp'];

  constructor(
    private readonly discordClient: DiscordClient,
    private readonly config: ConfigService,
  ) {}

  validate(config: Record<string, unknown>): string[] {
    const errors = validateChannelConfig(this.params, config);

    if (
      typeof config.keyword === 'string' &&
      config.keyword !== '' &&
      config.keyword.trim() === ''
    ) {
      errors.push('keyword must not be blank');
    }

    return errors;
  }

  async execute({ event }: NodeInput): Promise<NodeOutput> {
    return {
      id: asString(event?.id),
      content: asString(event?.content),
      author: asString(event?.author),
      channelId: asString(event?.channelId),
      timestamp: asString(event?.timestamp),
    };
  }

  async poll({ config }: PollInput): Promise<PolledEvent[]> {
    const channelId = asString(config.channelId).trim();
    const keyword = asString(config.keyword).trim().toLowerCase();

    assertSafeChannelId(channelId);
    if (!keyword) {
      throw new Error('Keyword is required');
    }

    const botToken = getRequiredBotToken(this.config);
    const messages = await this.discordClient.getChannelMessages(
      botToken,
      channelId,
    );

    return messages
      .filter(
        (msg) =>
          !msg.authorBot && msg.content.toLowerCase().includes(keyword),
      )
      .map((msg) => ({
        id: msg.id,
        payload: {
          id: msg.id,
          content: msg.content,
          author: msg.author,
          channelId: msg.channelId,
          timestamp: msg.timestamp,
        },
      }));
  }
}

/** Sends a message to a Discord channel. */
@Injectable()
export class DiscordSendMessageReaction implements NodeType {
  readonly service = 'discord';
  readonly operation = 'send_message';
  readonly kind = 'reaction';
  readonly description = 'Sends a message to a Discord channel.';
  readonly params = [
    CHANNEL_PARAM,
    {
      name: 'content',
      type: 'string',
      required: true,
      description: 'Message text to send (max 2000 characters).',
    },
  ] as const;
  readonly outputKeys = ['id', 'content', 'channelId', 'timestamp'];

  constructor(
    private readonly discordClient: DiscordClient,
    private readonly config: ConfigService,
  ) {}

  validate(config: Record<string, unknown>): string[] {
    const errors = validateChannelConfig(this.params, config, true);

    if (typeof config.content === 'string' && config.content !== '') {
      if (config.content.trim() === '') {
        errors.push('content must not be blank');
      } else if (
        !config.content.includes('{{') &&
        config.content.length > MAX_MESSAGE_LENGTH
      ) {
        errors.push(`content must be at most ${MAX_MESSAGE_LENGTH} characters`);
      }
    }

    return errors;
  }

  async execute({ config }: NodeInput): Promise<NodeOutput> {
    const channelId = asString(config.channelId).trim();
    const content = asString(config.content);

    assertSafeChannelId(channelId);
    if (!content.trim()) {
      throw new Error('Message content is required');
    }
    if (content.length > MAX_MESSAGE_LENGTH) {
      throw new Error(
        `Message content must be at most ${MAX_MESSAGE_LENGTH} characters`,
      );
    }

    const botToken = getRequiredBotToken(this.config);
    const sent = await this.discordClient.sendMessage(
      botToken,
      channelId,
      content,
    );

    return {
      id: sent.id,
      content: sent.content,
      channelId: sent.channelId,
      timestamp: sent.timestamp,
    };
  }
}
