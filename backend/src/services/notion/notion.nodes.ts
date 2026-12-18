import { Injectable } from '@nestjs/common';
import {
  checkParams,
  type NodeInput,
  type NodeOutput,
  type NodeType,
  type ParamSpec,
  type PollInput,
  type PolledEvent,
} from '../../nodes/node-type';
import { OAuthConnectionService } from '../../oauth/oauth-connection.service';
import { NotionClient } from './notion.client';

/** A Notion id: 32 hexadecimal characters, with or without dashes. */
const NOTION_ID_PATTERN =
  /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i;

const DATABASE_PARAMS = [
  {
    name: 'databaseId',
    type: 'string',
    required: true,
    description: 'ID of the Notion database.',
  },
] as const;

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

const TITLE_PARAM = {
  name: 'title',
  type: 'string',
  required: true,
  description: 'Title of the new page.',
} as const;

/** Longest text Notion accepts in one piece of rich text, so in a title. */
const MAX_TITLE_LENGTH = 2000;

const PAGE_PARAM = {
  name: 'pageId',
  type: 'string',
  required: true,
  description: 'ID of the Notion page.',
} as const;

const CONTENT_PARAM = {
  name: 'content',
  type: 'string',
  required: true,
  description: 'Text to add at the end of the page, one paragraph per line.',
} as const;

/** Longest text added to a page in one go, to keep one run to a few calls. */
const MAX_CONTENT_LENGTH = 10_000;

/** The Notion id parameters, with what each one identifies. */
const ID_PARAMS = { databaseId: 'database', pageId: 'page' } as const;

function validateConfig(
  params: readonly ParamSpec[],
  config: Record<string, unknown>,
  allowKeyPaths = false,
): string[] {
  const errors = checkParams(params, config);

  for (const [name, kind] of Object.entries(ID_PARAMS)) {
    const value = config[name];
    const isKeyPath =
      allowKeyPaths && typeof value === 'string' && value.includes('{{');

    if (
      typeof value === 'string' &&
      value !== '' &&
      !isKeyPath &&
      !NOTION_ID_PATTERN.test(value)
    ) {
      errors.push(
        `${name} must be a Notion ${kind} ID (32 hexadecimal characters)`,
      );
    }
  }
  return errors;
}

/** The problem with a title, or null when it can be used. */
/** The problem with a text parameter, or null when it can be used. */
function textError(
  name: string,
  text: string,
  maxLength: number,
  allowKeyPaths: boolean,
): string | null {
  if (text.trim() === '') {
    return `${name} must not be blank`;
  }
  if (!(allowKeyPaths && text.includes('{{')) && text.length > maxLength) {
    return `${name} must be at most ${maxLength} characters`;
  }
  return null;
}

/** Creates a page with a title in a Notion database. */
@Injectable()
export class NotionCreatePageReaction implements NodeType {
  readonly service = 'notion';
  readonly operation = 'create_page';
  readonly kind = 'reaction';
  readonly description = 'Creates a page in a Notion database.';
  readonly params = [...DATABASE_PARAMS, TITLE_PARAM] as const;
  readonly outputKeys = ['id', 'title', 'url'];

  constructor(
    private readonly notionClient: NotionClient,
    private readonly oauthConnection: OAuthConnectionService,
  ) {}

  validate(config: Record<string, unknown>): string[] {
    const errors = validateConfig(this.params, config, true);
    const { title } = config;

    if (typeof title === 'string' && title !== '') {
      const error = textError('title', title, MAX_TITLE_LENGTH, true);

      if (error) {
        errors.push(error);
      }
    }
    return errors;
  }

  async execute({ config, userId }: NodeInput): Promise<NodeOutput> {
    const databaseId = asString(config.databaseId);
    const title = asString(config.title);

    if (!NOTION_ID_PATTERN.test(databaseId)) {
      throw new Error('Invalid Notion database ID');
    }

    const error = textError('title', title, MAX_TITLE_LENGTH, false);

    if (error) {
      throw new Error(error);
    }

    const token = await this.oauthConnection.getValidAccessToken(
      userId,
      'notion',
    );
    const page = await this.notionClient.createPage(token, databaseId, title);

    return { id: page.id, title: page.title, url: page.url };
  }
}

/** Fires when a new page is added to a Notion database. */
@Injectable()
export class NotionPageAddedAction implements NodeType {
  readonly service = 'notion';
  readonly operation = 'page_added';
  readonly kind = 'action';
  readonly description = 'Fires when a new page is added to a database.';
  readonly params = DATABASE_PARAMS;
  readonly outputKeys = ['id', 'title', 'url', 'createdTime'];

  constructor(
    private readonly notionClient: NotionClient,
    private readonly oauthConnection: OAuthConnectionService,
  ) {}

  validate(config: Record<string, unknown>): string[] {
    return validateConfig(this.params, config);
  }

  async execute({ event }: NodeInput): Promise<NodeOutput> {
    return {
      id: asString(event?.id),
      title: asString(event?.title),
      url: asString(event?.url),
      createdTime: asString(event?.createdTime),
    };
  }

  async poll({ config, userId }: PollInput): Promise<PolledEvent[]> {
    const databaseId = asString(config.databaseId);

    if (!NOTION_ID_PATTERN.test(databaseId)) {
      throw new Error('Invalid Notion database ID');
    }

    const token = await this.oauthConnection.getValidAccessToken(
      userId,
      'notion',
    );
    const pages = await this.notionClient.getNewestPages(token, databaseId);

    return pages.map((page) => ({
      id: page.id,
      payload: {
        id: page.id,
        title: page.title,
        url: page.url,
        createdTime: page.createdTime,
      },
    }));
  }
}

/** Adds text at the end of a Notion page, one paragraph per line. */
@Injectable()
export class NotionAppendContentReaction implements NodeType {
  readonly service = 'notion';
  readonly operation = 'append_content';
  readonly kind = 'reaction';
  readonly description = 'Adds text at the end of a Notion page.';
  readonly params = [PAGE_PARAM, CONTENT_PARAM] as const;
  readonly outputKeys = ['pageId', 'blockCount'];

  constructor(
    private readonly notionClient: NotionClient,
    private readonly oauthConnection: OAuthConnectionService,
  ) {}

  validate(config: Record<string, unknown>): string[] {
    const errors = validateConfig(this.params, config, true);
    const { content } = config;

    if (typeof content === 'string' && content !== '') {
      const error = textError('content', content, MAX_CONTENT_LENGTH, true);

      if (error) {
        errors.push(error);
      }
    }
    return errors;
  }

  async execute({ config, userId }: NodeInput): Promise<NodeOutput> {
    const pageId = asString(config.pageId);
    const content = asString(config.content);

    if (!NOTION_ID_PATTERN.test(pageId)) {
      throw new Error('Invalid Notion page ID');
    }

    const error = textError('content', content, MAX_CONTENT_LENGTH, false);

    if (error) {
      throw new Error(error);
    }

    const token = await this.oauthConnection.getValidAccessToken(
      userId,
      'notion',
    );
    const blockCount = await this.notionClient.appendContent(
      token,
      pageId,
      content,
    );

    return { pageId, blockCount };
  }
}
