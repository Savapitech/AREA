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

function validateDatabaseConfig(
  params: readonly ParamSpec[],
  config: Record<string, unknown>,
  allowKeyPaths = false,
): string[] {
  const errors = checkParams(DATABASE_PARAMS, config);
  const { databaseId } = config;
  const skipCheck =
    allowKeyPaths &&
    typeof databaseId === 'string' &&
    databaseId.includes('{{');

  if (
    typeof databaseId === 'string' &&
    databaseId !== '' &&
    !skipCheck &&
    !NOTION_ID_PATTERN.test(databaseId)
  ) {
    errors.push(
      'databaseId must be a Notion database ID (32 hexadecimal characters)',
    );
  }
  return errors;
}

/** The problem with a title, or null when it can be used. */
function titleError(title: string, allowKeyPaths: boolean): string | null {
  if (title.trim() === '') {
    return 'title must not be blank';
  }
  if (
    !(allowKeyPaths && title.includes('{{')) &&
    title.length > MAX_TITLE_LENGTH
  ) {
    return `title must be at most ${MAX_TITLE_LENGTH} characters`;
  }
  return null;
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
    return validateDatabaseConfig(this.params, config);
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
    const errors = validateDatabaseConfig(this.params, config, true);
    const { title } = config;

    if (typeof title === 'string' && title !== '') {
      const error = titleError(title, true);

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

    const error = titleError(title, false);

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
