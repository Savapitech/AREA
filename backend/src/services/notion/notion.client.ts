import { Injectable } from '@nestjs/common';
import { thirdPartyFetch } from '../../common/third-party-fetch';

const NOTION_API = 'https://api.notion.com/v1';
const NOTION_VERSION = '2025-09-03';

/** Longest text Notion accepts in one piece of rich text. */
const MAX_RICH_TEXT_LENGTH = 2000;
/** Most blocks Notion accepts in one request to add blocks to a page. */
const MAX_BLOCKS_PER_REQUEST = 100;

export interface NotionPageItem {
  id: string;
  title: string;
  url: string;
  createdTime: string;
}

export interface NotionCreatedPage {
  id: string;
  title: string;
  url: string;
}

interface NotionApiPage {
  id?: unknown;
  url?: unknown;
  created_time?: unknown;
  properties?: Record<
    string,
    { type?: unknown; title?: { plain_text?: unknown }[] }
  >;
}

/** The text of the title property of a page, whatever its name. */
function pageTitle(properties: NotionApiPage['properties']): string {
  for (const property of Object.values(properties ?? {})) {
    if (property.type === 'title' && Array.isArray(property.title)) {
      return property.title
        .map((part) =>
          typeof part.plain_text === 'string' ? part.plain_text : '',
        )
        .join('');
    }
  }
  return '';
}

/**
 * One paragraph for each line of a text that is not empty. A line longer than
 * Notion accepts in one piece is cut in several pieces of the same paragraph.
 */
function toParagraphs(text: string) {
  return text
    .split(/\r?\n/)
    .filter((line) => line.trim() !== '')
    .map((line) => {
      const richText: { text: { content: string } }[] = [];

      for (let start = 0; start < line.length; start += MAX_RICH_TEXT_LENGTH) {
        richText.push({
          text: { content: line.slice(start, start + MAX_RICH_TEXT_LENGTH) },
        });
      }
      return { type: 'paragraph', paragraph: { rich_text: richText } };
    });
}

/** What Notion answered when a call failed: its code and message if it sent them. */
async function errorMessage(response: Response): Promise<string> {
  const text = await response.text();

  try {
    const body = JSON.parse(text) as { code?: unknown; message?: unknown };

    if (typeof body.code === 'string' && typeof body.message === 'string') {
      return `Notion API error ${response.status} (${body.code}): ${body.message}`;
    }
  } catch {
    // Not JSON: only the status is reported.
  }
  return `Notion API error ${response.status}`;
}

/** HTTP client for the Notion REST API. */
@Injectable()
export class NotionClient {
  private async request<T>(
    token: string,
    path: string,
    init?: RequestInit,
  ): Promise<T> {
    const headers = new Headers(init?.headers);
    headers.set('Authorization', `Bearer ${token}`);
    headers.set('Notion-Version', NOTION_VERSION);
    if (!headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    const res = await thirdPartyFetch(`${NOTION_API}${path}`, {
      ...init,
      headers,
    });

    if (!res.ok) {
      throw new Error(await errorMessage(res));
    }

    return res.json() as Promise<T>;
  }

  /**
   * The first data source of a database. Since Notion split the two, pages
   * are listed and created in a data source, while users copy the id of the
   * database.
   */
  async getDataSourceId(token: string, databaseId: string): Promise<string> {
    const database = await this.request<{ data_sources?: { id?: unknown }[] }>(
      token,
      `/databases/${encodeURIComponent(databaseId)}`,
    );
    const id = database.data_sources?.[0]?.id;

    if (typeof id !== 'string') {
      throw new Error('Notion database has no data source');
    }
    return id;
  }

  /** The pages of a database, the most recently created first. */
  async getNewestPages(
    token: string,
    databaseId: string,
    limit = 20,
  ): Promise<NotionPageItem[]> {
    const dataSourceId = await this.getDataSourceId(token, databaseId);
    const clampedLimit = Math.min(Math.max(Math.trunc(limit), 1), 100);
    const result = await this.request<{ results?: NotionApiPage[] }>(
      token,
      `/data_sources/${encodeURIComponent(dataSourceId)}/query`,
      {
        method: 'POST',
        body: JSON.stringify({
          sorts: [{ timestamp: 'created_time', direction: 'descending' }],
          page_size: clampedLimit,
        }),
      },
    );

    return (result.results ?? []).map((page) => ({
      id: String(page.id),
      title: pageTitle(page.properties),
      url: typeof page.url === 'string' ? page.url : '',
      createdTime:
        typeof page.created_time === 'string' ? page.created_time : '',
    }));
  }

  /** Creates a page with a title in the first data source of a database. */
  async createPage(
    token: string,
    databaseId: string,
    title: string,
  ): Promise<NotionCreatedPage> {
    const dataSourceId = await this.getDataSourceId(token, databaseId);
    const page = await this.request<{ id?: unknown; url?: unknown }>(
      token,
      '/pages',
      {
        method: 'POST',
        body: JSON.stringify({
          parent: { data_source_id: dataSourceId },
          // The title property always has the id "title", whatever its name.
          properties: { title: { title: [{ text: { content: title } }] } },
        }),
      },
    );

    return {
      id: String(page.id),
      title,
      url: typeof page.url === 'string' ? page.url : '',
    };
  }

  /**
   * Adds the text at the end of a page, one paragraph per line, and returns
   * the number of paragraphs. Notion takes 100 blocks per request at most.
   */
  async appendContent(
    token: string,
    pageId: string,
    text: string,
  ): Promise<number> {
    const blocks = toParagraphs(text);

    for (
      let start = 0;
      start < blocks.length;
      start += MAX_BLOCKS_PER_REQUEST
    ) {
      await this.request(
        token,
        `/blocks/${encodeURIComponent(pageId)}/children`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            children: blocks.slice(start, start + MAX_BLOCKS_PER_REQUEST),
          }),
        },
      );
    }
    return blocks.length;
  }
}
