import { Global, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { OAuthProviderRegistry } from '../../oauth/providers/oauth-provider.registry';
import { buildNotionOAuthProvider } from './notion';
import { NotionModule } from './notion.module';
import { NotionClient } from './notion.client';
import { NodeRegistry } from '../../nodes/node-registry.service';
import { NodesModule } from '../../nodes/nodes.module';
import { OAuthConnectionService } from '../../oauth/oauth-connection.service';
import {
  NotionAppendContentReaction,
  NotionPageAddedAction,
  NotionCreatePageReaction,
} from './notion.nodes';

describe('buildNotionOAuthProvider', () => {
  it('builds the Notion OAuth provider from NOTION_CLIENT_ID, NOTION_CLIENT_SECRET, and API_URL', () => {
    const config = new ConfigService({
      NOTION_CLIENT_ID: 'notion-client-id',
      NOTION_CLIENT_SECRET: 'notion-client-secret',
      API_URL: 'http://localhost:3000/',
    });

    expect(buildNotionOAuthProvider(config)).toEqual({
      name: 'notion',
      authorizationUrl: 'https://api.notion.com/v1/oauth/authorize',
      tokenUrl: 'https://api.notion.com/v1/oauth/token',
      clientId: 'notion-client-id',
      clientSecret: 'notion-client-secret',
      redirectUri: 'http://localhost:3000/oauth/notion/callback',
      scopes: [],
      supportsPkce: false,
      authorizationParams: { owner: 'user' },
      tokenAuthMethod: 'client_secret_basic',
      tokenRequestFormat: 'json',
    });
  });

  it('prefers explicit NOTION_REDIRECT_URI over API_URL when set', () => {
    const config = new ConfigService({
      NOTION_CLIENT_ID: 'notion-client-id',
      NOTION_CLIENT_SECRET: 'notion-client-secret',
      API_URL: 'http://localhost:3000',
      NOTION_REDIRECT_URI: 'https://area.example.com/oauth/notion/callback',
    });

    expect(buildNotionOAuthProvider(config)?.redirectUri).toBe(
      'https://area.example.com/oauth/notion/callback',
    );
  });

  it('returns null without throwing when Notion credentials are missing or blank', () => {
    const missingBoth = new ConfigService({ API_URL: 'http://localhost:3000' });
    expect(buildNotionOAuthProvider(missingBoth)).toBeNull();

    const blankSecret = new ConfigService({
      NOTION_CLIENT_ID: 'notion-client-id',
      NOTION_CLIENT_SECRET: '   ',
      API_URL: 'http://localhost:3000',
    });
    expect(buildNotionOAuthProvider(blankSecret)).toBeNull();
  });

  it('returns null when there is no redirect URI to build', () => {
    const config = new ConfigService({
      NOTION_CLIENT_ID: 'notion-client-id',
      NOTION_CLIENT_SECRET: 'notion-client-secret',
    });

    expect(buildNotionOAuthProvider(config)).toBeNull();
  });
});

describe('Notion Action nodes', () => {
  const DATABASE_ID = 'd9824bdc-8445-4327-be8b-5b47500af6ce';

  const getNewestPages = jest.fn();
  const getValidAccessToken = jest.fn();
  const node = new NotionPageAddedAction(
    { getNewestPages } as unknown as NotionClient,
    { getValidAccessToken } as unknown as OAuthConnectionService,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    getValidAccessToken.mockResolvedValue('notion-token');
  });

  it.each([
    ['with dashes', DATABASE_ID],
    ['without dashes', DATABASE_ID.replaceAll('-', '')],
    ['in upper case', DATABASE_ID.toUpperCase()],
  ])('accepts a database ID %s', (_, databaseId) => {
    expect(node.validate({ databaseId })).toEqual([]);
  });

  it.each([
    ['missing', {}],
    ['empty', { databaseId: '' }],
    ['a number', { databaseId: 42 }],
    ['too short', { databaseId: 'd9824bdc' }],
    ['not hexadecimal', { databaseId: 'z'.repeat(32) }],
    ['a path', { databaseId: `x/../../${DATABASE_ID}` }],
    ['a pasted URL', { databaseId: `https://www.notion.so/${DATABASE_ID}` }],
    ['an unknown parameter', { databaseId: DATABASE_ID, color: 'red' }],
  ])('rejects a database ID that is %s', (_, config) => {
    expect(node.validate(config).length).toBeGreaterThan(0);
  });

  it('returns the exact declared outputKeys with consistent types', async () => {
    const output = await node.execute({
      config: { databaseId: DATABASE_ID },
      event: {
        id: 'page-1',
        title: 'Write the docs',
        url: 'https://www.notion.so/page-1',
        createdTime: '2026-12-15T10:00:00.000Z',
      },
      userId: 'user-1',
    });

    expect(Object.keys(output)).toEqual(node.outputKeys);
    expect(output).toEqual({
      id: 'page-1',
      title: 'Write the docs',
      url: 'https://www.notion.so/page-1',
      createdTime: '2026-12-15T10:00:00.000Z',
    });

    const fallback = await node.execute({
      config: { databaseId: DATABASE_ID },
      userId: 'user-1',
    });

    expect(Object.keys(fallback)).toEqual(node.outputKeys);
    expect(fallback.title).toBe('');
  });

  it('polls the database with the Notion token of the user', async () => {
    getNewestPages.mockResolvedValue([
      {
        id: 'page-2',
        title: 'Second',
        url: 'https://www.notion.so/page-2',
        createdTime: '2026-12-15T11:00:00.000Z',
      },
    ]);

    const events = await node.poll({
      config: { databaseId: DATABASE_ID },
      userId: 'user-1',
    });

    expect(getValidAccessToken).toHaveBeenCalledWith('user-1', 'notion');
    expect(getNewestPages).toHaveBeenCalledWith('notion-token', DATABASE_ID);
    expect(events).toEqual([
      {
        id: 'page-2',
        payload: {
          id: 'page-2',
          title: 'Second',
          url: 'https://www.notion.so/page-2',
          createdTime: '2026-12-15T11:00:00.000Z',
        },
      },
    ]);
  });

  it('refuses an invalid database ID before asking for a token', async () => {
    await expect(
      node.poll({ config: { databaseId: '../users' }, userId: 'user-1' }),
    ).rejects.toThrow('Invalid Notion database ID');

    expect(getValidAccessToken).not.toHaveBeenCalled();
    expect(getNewestPages).not.toHaveBeenCalled();
  });

  it('does not call Notion when the user is not connected', async () => {
    getValidAccessToken.mockRejectedValue(new Error('not connected'));

    await expect(
      node.poll({ config: { databaseId: DATABASE_ID }, userId: 'user-1' }),
    ).rejects.toThrow('not connected');

    expect(getNewestPages).not.toHaveBeenCalled();
  });
});

describe('Notion append_content REAction', () => {
  const PAGE_ID = '3c90c3cc-0d44-4b50-8888-8dd25736052a';

  const appendContent = jest.fn();
  const getValidAccessToken = jest.fn();
  const node = new NotionAppendContentReaction(
    { appendContent } as unknown as NotionClient,
    { getValidAccessToken } as unknown as OAuthConnectionService,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    getValidAccessToken.mockResolvedValue('notion-token');
    appendContent.mockResolvedValue(2);
  });

  it('accepts a page ID and a content', () => {
    expect(node.validate({ pageId: PAGE_ID, content: 'Hello' })).toEqual([]);
  });

  it('accepts key paths in the page ID and in the content', () => {
    expect(
      node.validate({
        pageId: '{{ create_page.id }}',
        content: 'Issue: {{ trigger.title }}',
      }),
    ).toEqual([]);
  });

  it.each([
    ['a missing content', { pageId: PAGE_ID }],
    ['an empty content', { pageId: PAGE_ID, content: '' }],
    ['a blank content', { pageId: PAGE_ID, content: ' \n  ' }],
    [
      'a content that is too long',
      { pageId: PAGE_ID, content: 'a'.repeat(10_001) },
    ],
    ['a content that is a number', { pageId: PAGE_ID, content: 42 }],
    ['a missing page ID', { content: 'Hello' }],
    ['an invalid page ID', { pageId: '../users', content: 'Hello' }],
    ['a database ID', { databaseId: PAGE_ID, content: 'Hello' }],
    ['an unknown parameter', { pageId: PAGE_ID, content: 'Hi', color: 'red' }],
  ])('rejects %s', (_, config) => {
    expect(node.validate(config).length).toBeGreaterThan(0);
  });

  it('says whether the id is a page or a database', () => {
    expect(node.validate({ pageId: 'nope', content: 'Hi' })).toContain(
      'pageId must be a Notion page ID (32 hexadecimal characters)',
    );
  });

  it('accepts a long content that holds a key path, as its size is not known yet', () => {
    expect(
      node.validate({
        pageId: PAGE_ID,
        content: `{{ trigger.body }}${'a'.repeat(10_001)}`,
      }),
    ).toEqual([]);
  });

  it('adds the content with the Notion token of the user', async () => {
    const output = await node.execute({
      config: { pageId: PAGE_ID, content: 'One\nTwo' },
      userId: 'user-1',
    });

    expect(getValidAccessToken).toHaveBeenCalledWith('user-1', 'notion');
    expect(appendContent).toHaveBeenCalledWith(
      'notion-token',
      PAGE_ID,
      'One\nTwo',
    );
    expect(Object.keys(output)).toEqual(node.outputKeys);
    expect(output).toEqual({ pageId: PAGE_ID, blockCount: 2 });
  });

  it('refuses an invalid page ID before asking for a token', async () => {
    await expect(
      node.execute({
        config: { pageId: '../users', content: 'Hello' },
        userId: 'user-1',
      }),
    ).rejects.toThrow('Invalid Notion page ID');

    expect(getValidAccessToken).not.toHaveBeenCalled();
    expect(appendContent).not.toHaveBeenCalled();
  });

  it.each([
    ['blank', '  \n ', 'content must not be blank'],
    [
      'too long',
      'a'.repeat(10_001),
      'content must be at most 10000 characters',
    ],
  ])(
    'refuses a content that is %s once its key paths are replaced',
    async (_, content, message) => {
      await expect(
        node.execute({
          config: { pageId: PAGE_ID, content },
          userId: 'user-1',
        }),
      ).rejects.toThrow(message);

      expect(appendContent).not.toHaveBeenCalled();
    },
  );

  it('adds nothing when the user is not connected', async () => {
    getValidAccessToken.mockRejectedValue(new Error('not connected'));

    await expect(
      node.execute({
        config: { pageId: PAGE_ID, content: 'Hello' },
        userId: 'user-1',
      }),
    ).rejects.toThrow('not connected');

    expect(appendContent).not.toHaveBeenCalled();
  });
});

describe('NotionModule', () => {
  async function createNotionTestModule(env: Record<string, string>) {
    const fakeDataSource = {
      options: { type: 'postgres' },
      entityMetadatas: [],
      getRepository: () => ({}),
      getTreeRepository: () => ({}),
    };

    @Global()
    @Module({
      providers: [
        { provide: DataSource, useValue: fakeDataSource },
        { provide: getDataSourceToken(), useValue: fakeDataSource },
      ],
      exports: [DataSource, getDataSourceToken()],
    })
    class FakeDatabaseModule {}

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          ignoreEnvVars: true,
          load: [
            () => ({
              JWT_SECRET: 'a'.repeat(64),
              OAUTH_TOKEN_ENCRYPTION_KEY: 'a'.repeat(64),
              API_URL: 'http://localhost:3000',
              SMTP_HOST: 'localhost',
              SMTP_PORT: '1025',
              ...env,
            }),
          ],
        }),
        FakeDatabaseModule,
        NodesModule,
        NotionModule,
      ],
    }).compile();

    await moduleRef.init();
    return moduleRef;
  }

  it('registers the notion OAuth provider in OAuthProviderRegistry when credentials are configured', async () => {
    const moduleRef = await createNotionTestModule({
      NOTION_CLIENT_ID: 'notion-client-id',
      NOTION_CLIENT_SECRET: 'notion-client-secret',
    });

    expect(moduleRef.get(NotionClient)).toBeInstanceOf(NotionClient);
    expect(
      moduleRef.get(NodeRegistry).get('notion', 'page_added'),
    ).toBeDefined();

    expect(
      moduleRef.get(NodeRegistry).get('notion', 'create_page'),
    ).toBeDefined();

    expect(
      moduleRef.get(NodeRegistry).get('notion', 'append_content'),
    ).toBeDefined();

    const oauthRegistry = moduleRef.get(OAuthProviderRegistry);
    expect(oauthRegistry.all()).toContain('notion');
    expect(oauthRegistry.allUnavailable()).not.toContain('notion');
    expect(oauthRegistry.get('notion').authorizationParams).toEqual({
      owner: 'user',
    });

    await moduleRef.close();
  });

  it('marks notion unavailable and boots cleanly when credentials are absent', async () => {
    const moduleRef = await createNotionTestModule({
      NOTION_CLIENT_ID: '',
      NOTION_CLIENT_SECRET: '',
    });

    const oauthRegistry = moduleRef.get(OAuthProviderRegistry);
    expect(oauthRegistry.all()).not.toContain('notion');
    expect(oauthRegistry.allUnavailable()).toContain('notion');

    await moduleRef.close();
  });
});

describe('NotionClient', () => {
  const originalFetch = global.fetch;
  let client: NotionClient;
  let fetchSpy: jest.SpiedFunction<typeof fetch>;

  const DATABASE_ID = 'd9824bdc-8445-4327-be8b-5b47500af6ce';
  const DATA_SOURCE_ID = '3c90c3cc-0d44-4b50-8888-8dd25736052a';

  beforeEach(() => {
    global.fetch = originalFetch;
    client = new NotionClient();
    fetchSpy = jest.spyOn(global, 'fetch');
  });

  afterEach(() => {
    fetchSpy.mockRestore();
    global.fetch = originalFetch;
  });

  function databaseResponse() {
    return Response.json({
      object: 'database',
      data_sources: [{ id: DATA_SOURCE_ID, name: 'Tasks' }],
    });
  }

  it('finds the data source of a database with Bearer authorization and a pinned version', async () => {
    fetchSpy.mockResolvedValueOnce(databaseResponse());

    await expect(client.getDataSourceId('token', DATABASE_ID)).resolves.toBe(
      DATA_SOURCE_ID,
    );

    const [url, init] = fetchSpy.mock.calls[0];
    const headers = new Headers(init?.headers);

    expect(url).toBe(`https://api.notion.com/v1/databases/${DATABASE_ID}`);
    expect(headers.get('Authorization')).toBe('Bearer token');
    expect(headers.get('Notion-Version')).toBe('2025-09-03');
  });

  it('fails when a database has no data source', async () => {
    fetchSpy.mockResolvedValueOnce(
      Response.json({ object: 'database', data_sources: [] }),
    );

    await expect(client.getDataSourceId('token', DATABASE_ID)).rejects.toThrow(
      'Notion database has no data source',
    );
  });

  it('lists the newest pages of a database and maps their fields', async () => {
    fetchSpy.mockResolvedValueOnce(databaseResponse()).mockResolvedValueOnce(
      Response.json({
        results: [
          {
            id: 'page-2',
            url: 'https://www.notion.so/page-2',
            created_time: '2026-12-15T10:00:00.000Z',
            properties: {
              Status: { type: 'select' },
              Task: {
                type: 'title',
                title: [{ plain_text: 'Write ' }, { plain_text: 'the docs' }],
              },
            },
          },
          { id: 'page-1', properties: {} },
        ],
      }),
    );

    const pages = await client.getNewestPages('token', DATABASE_ID, 5);

    expect(pages).toEqual([
      {
        id: 'page-2',
        title: 'Write the docs',
        url: 'https://www.notion.so/page-2',
        createdTime: '2026-12-15T10:00:00.000Z',
      },
      { id: 'page-1', title: '', url: '', createdTime: '' },
    ]);

    const [url, init] = fetchSpy.mock.calls[1];

    expect(url).toBe(
      `https://api.notion.com/v1/data_sources/${DATA_SOURCE_ID}/query`,
    );
    expect(init?.method).toBe('POST');
    expect(JSON.parse(init?.body as string)).toEqual({
      sorts: [{ timestamp: 'created_time', direction: 'descending' }],
      page_size: 5,
    });
  });

  it('clamps the page size between 1 and 100 and encodes the ids in the path', async () => {
    fetchSpy
      .mockResolvedValueOnce(databaseResponse())
      .mockResolvedValueOnce(Response.json({ results: [] }))
      .mockResolvedValueOnce(databaseResponse())
      .mockResolvedValueOnce(Response.json({ results: [] }));

    await client.getNewestPages('token', 'a/b?c', 1000);
    await client.getNewestPages('token', DATABASE_ID, 0);

    expect(fetchSpy.mock.calls[0][0]).toBe(
      'https://api.notion.com/v1/databases/a%2Fb%3Fc',
    );
    expect(JSON.parse(fetchSpy.mock.calls[1][1]?.body as string)).toMatchObject(
      { page_size: 100 },
    );
    expect(JSON.parse(fetchSpy.mock.calls[3][1]?.body as string)).toMatchObject(
      { page_size: 1 },
    );
  });

  it('reports the code and the message of a Notion error', async () => {
    fetchSpy.mockResolvedValueOnce(
      Response.json(
        {
          object: 'error',
          status: 404,
          code: 'object_not_found',
          message: 'Could not find database with ID: d9824bdc.',
        },
        { status: 404 },
      ),
    );

    await expect(client.getDataSourceId('token', DATABASE_ID)).rejects.toThrow(
      'Notion API error 404 (object_not_found): Could not find database with ID: d9824bdc.',
    );
  });

  it('reports only the status when the error is not JSON', async () => {
    fetchSpy.mockResolvedValueOnce(
      new Response('Bad gateway', { status: 502 }),
    );

    await expect(client.getDataSourceId('token', DATABASE_ID)).rejects.toThrow(
      /^Notion API error 502$/,
    );
  });
});
