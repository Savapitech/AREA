import { Injectable } from '@nestjs/common';
import {
  checkParams,
  type NodeInput,
  type NodeOutput,
  type NodeType,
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

function validateDatabaseConfig(config: Record<string, unknown>): string[] {
  const errors = checkParams(DATABASE_PARAMS, config);
  const { databaseId } = config;

  if (
    typeof databaseId === 'string' &&
    databaseId !== '' &&
    !NOTION_ID_PATTERN.test(databaseId)
  ) {
    errors.push(
      'databaseId must be a Notion database ID (32 hexadecimal characters)',
    );
  }
  return errors;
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
    return validateDatabaseConfig(config);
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
