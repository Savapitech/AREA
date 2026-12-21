import { Global, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { OAuthProviderRegistry } from '../../oauth/providers/oauth-provider.registry';
import { buildTodoistOAuthProvider } from './todoist';
import { TodoistModule } from './todoist.module';
import { TodoistClient, TodoistUnauthorizedError } from './todoist.client';

describe('buildTodoistOAuthProvider', () => {
  it('builds the Todoist OAuth provider from TODOIST_CLIENT_ID, TODOIST_CLIENT_SECRET, and API_URL', () => {
    const config = new ConfigService({
      TODOIST_CLIENT_ID: 'todoist-client-id',
      TODOIST_CLIENT_SECRET: 'todoist-client-secret',
      API_URL: 'http://localhost:3000/',
    });

    expect(buildTodoistOAuthProvider(config)).toEqual({
      name: 'todoist',
      authorizationUrl: 'https://app.todoist.com/oauth/authorize',
      tokenUrl: 'https://api.todoist.com/oauth/access_token',
      clientId: 'todoist-client-id',
      clientSecret: 'todoist-client-secret',
      redirectUri: 'http://localhost:3000/oauth/todoist/callback',
      scopes: ['data:read_write'],
      supportsPkce: false,
      revokeToken: expect.any(Function),
    });
  });

  it('prefers explicit TODOIST_REDIRECT_URI over API_URL when set', () => {
    const config = new ConfigService({
      TODOIST_CLIENT_ID: 'todoist-client-id',
      TODOIST_CLIENT_SECRET: 'todoist-client-secret',
      API_URL: 'http://localhost:3000',
      TODOIST_REDIRECT_URI: 'https://area.example.com/oauth/todoist/callback',
    });

    expect(buildTodoistOAuthProvider(config)?.redirectUri).toBe(
      'https://area.example.com/oauth/todoist/callback',
    );
  });

  it('returns null without throwing when Todoist credentials are missing or blank', () => {
    const missingBoth = new ConfigService({ API_URL: 'http://localhost:3000' });
    expect(buildTodoistOAuthProvider(missingBoth)).toBeNull();

    const blankSecret = new ConfigService({
      TODOIST_CLIENT_ID: 'todoist-client-id',
      TODOIST_CLIENT_SECRET: '   ',
      API_URL: 'http://localhost:3000',
    });
    expect(buildTodoistOAuthProvider(blankSecret)).toBeNull();
  });

  it('returns null when there is no redirect URI to build', () => {
    const config = new ConfigService({
      TODOIST_CLIENT_ID: 'todoist-client-id',
      TODOIST_CLIENT_SECRET: 'todoist-client-secret',
    });

    expect(buildTodoistOAuthProvider(config)).toBeNull();
  });

  describe('revocation', () => {
    const originalFetch = global.fetch;
    let fetchSpy: jest.SpiedFunction<typeof fetch>;

    function provider() {
      const built = buildTodoistOAuthProvider(
        new ConfigService({
          TODOIST_CLIENT_ID: 'todoist-client-id',
          TODOIST_CLIENT_SECRET: 'todoist-client-secret',
          API_URL: 'http://localhost:3000',
        }),
      );

      if (!built?.revokeToken) {
        throw new Error('Expected a provider that can revoke tokens');
      }
      return built.revokeToken;
    }

    beforeEach(() => {
      global.fetch = originalFetch;
      fetchSpy = jest.spyOn(global, 'fetch');
    });

    afterEach(() => {
      fetchSpy.mockRestore();
      global.fetch = originalFetch;
    });

    it('revokes an access token with Basic credentials and a JSON body', async () => {
      fetchSpy.mockResolvedValueOnce(Response.json(null));

      await provider()('access-token', 'access_token');

      const [url, init] = fetchSpy.mock.calls[0];
      const headers = new Headers(init?.headers);
      const credentials = Buffer.from(
        'todoist-client-id:todoist-client-secret',
      ).toString('base64');

      expect(url).toBe('https://api.todoist.com/api/v1/revoke');
      expect(init?.method).toBe('POST');
      expect(headers.get('Authorization')).toBe(`Basic ${credentials}`);
      expect(headers.get('Content-Type')).toBe('application/json');
      expect(JSON.parse(init?.body as string)).toEqual({
        token: 'access-token',
        token_type_hint: 'access_token',
      });
    });

    it('does not call Todoist for a refresh token', async () => {
      await provider()('refresh-token', 'refresh_token');

      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('fails when Todoist refuses the revocation', async () => {
      fetchSpy.mockResolvedValueOnce(new Response('{}', { status: 401 }));

      await expect(provider()('access-token', 'access_token')).rejects.toThrow(
        'Todoist token revocation failed (401)',
      );
    });
  });
});

describe('TodoistModule', () => {
  async function createTodoistTestModule(env: Record<string, string>) {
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
        TodoistModule,
      ],
    }).compile();

    await moduleRef.init();
    return moduleRef;
  }

  it('registers the todoist OAuth provider in OAuthProviderRegistry when credentials are configured', async () => {
    const moduleRef = await createTodoistTestModule({
      TODOIST_CLIENT_ID: 'todoist-client-id',
      TODOIST_CLIENT_SECRET: 'todoist-client-secret',
    });

    const oauthRegistry = moduleRef.get(OAuthProviderRegistry);
    expect(moduleRef.get(TodoistClient)).toBeInstanceOf(TodoistClient);
    expect(oauthRegistry.all()).toContain('todoist');
    expect(oauthRegistry.allUnavailable()).not.toContain('todoist');
    expect(oauthRegistry.get('todoist').scopes).toEqual(['data:read_write']);

    await moduleRef.close();
  });

  it('marks todoist unavailable and boots cleanly when credentials are absent', async () => {
    const moduleRef = await createTodoistTestModule({
      TODOIST_CLIENT_ID: '',
      TODOIST_CLIENT_SECRET: '',
    });

    const oauthRegistry = moduleRef.get(OAuthProviderRegistry);
    expect(oauthRegistry.all()).not.toContain('todoist');
    expect(oauthRegistry.allUnavailable()).toContain('todoist');

    await moduleRef.close();
  });
});

describe('TodoistClient', () => {
  const originalFetch = global.fetch;
  let client: TodoistClient;
  let fetchSpy: jest.SpiedFunction<typeof fetch>;

  beforeEach(() => {
    global.fetch = originalFetch;
    client = new TodoistClient();
    fetchSpy = jest.spyOn(global, 'fetch');
  });

  afterEach(() => {
    fetchSpy.mockRestore();
    global.fetch = originalFetch;
  });

  /** The URL of the first call, to read its path and its parameters. */
  function firstUrl(): URL {
    return new URL(fetchSpy.mock.calls[0][0] as string);
  }

  it('lists the tasks with a label, with Bearer authorization, and maps their fields', async () => {
    fetchSpy.mockResolvedValueOnce(
      Response.json({
        results: [
          {
            id: '6XGgmFVcrG5RRjVr',
            content: 'Buy milk',
            description: 'Two liters',
            labels: ['urgent', 'home'],
            added_at: '2026-12-19T09:00:00Z',
          },
          { id: '6fFPHV272WWh3gpW' },
        ],
        next_cursor: null,
      }),
    );

    const tasks = await client.getTasksWithLabel('token', 'urgent');

    expect(tasks).toEqual([
      {
        id: '6XGgmFVcrG5RRjVr',
        content: 'Buy milk',
        description: 'Two liters',
        labels: ['urgent', 'home'],
        addedAt: '2026-12-19T09:00:00Z',
        completedAt: '',
        url: 'https://app.todoist.com/app/task/6XGgmFVcrG5RRjVr',
      },
      {
        id: '6fFPHV272WWh3gpW',
        content: '',
        description: '',
        labels: [],
        addedAt: '',
        completedAt: '',
        url: 'https://app.todoist.com/app/task/6fFPHV272WWh3gpW',
      },
    ]);

    const [, init] = fetchSpy.mock.calls[0];

    expect(firstUrl().origin + firstUrl().pathname).toBe(
      'https://api.todoist.com/api/v1/tasks',
    );
    expect(firstUrl().searchParams.get('label')).toBe('urgent');
    expect(firstUrl().searchParams.get('limit')).toBe('200');
    expect(new Headers(init?.headers).get('Authorization')).toBe(
      'Bearer token',
    );
  });

  it('encodes a label so that it cannot change the request', async () => {
    fetchSpy.mockResolvedValueOnce(Response.json({ results: [] }));

    await client.getTasksWithLabel('token', 'a&limit=1#x');

    expect(firstUrl().pathname).toBe('/api/v1/tasks');
    expect(firstUrl().searchParams.get('label')).toBe('a&limit=1#x');
    expect(firstUrl().searchParams.get('limit')).toBe('200');
  });

  it('lists the tasks completed between two dates, written without milliseconds', async () => {
    fetchSpy.mockResolvedValueOnce(
      Response.json({
        items: [
          {
            id: '6XGgmFVcrG5RRjVr',
            content: 'Buy milk',
            labels: [],
            completed_at: '2026-12-19T10:30:00Z',
          },
        ],
      }),
    );

    const tasks = await client.getCompletedTasks(
      'token',
      new Date('2026-12-18T10:00:00.123Z'),
      new Date('2026-12-19T10:00:00.456Z'),
    );

    expect(tasks).toEqual([
      {
        id: '6XGgmFVcrG5RRjVr',
        content: 'Buy milk',
        description: '',
        labels: [],
        addedAt: '',
        completedAt: '2026-12-19T10:30:00Z',
        url: 'https://app.todoist.com/app/task/6XGgmFVcrG5RRjVr',
      },
    ]);
    expect(firstUrl().pathname).toBe(
      '/api/v1/tasks/completed/by_completion_date',
    );
    expect(firstUrl().searchParams.get('since')).toBe('2026-12-18T10:00:00Z');
    expect(firstUrl().searchParams.get('until')).toBe('2026-12-19T10:00:00Z');
    expect(firstUrl().searchParams.get('limit')).toBe('200');
  });

  it('returns an empty list when Todoist sends no task', async () => {
    fetchSpy
      .mockResolvedValueOnce(Response.json({}))
      .mockResolvedValueOnce(Response.json({}));

    await expect(client.getTasksWithLabel('token', 'urgent')).resolves.toEqual(
      [],
    );
    await expect(
      client.getCompletedTasks('token', new Date(), new Date()),
    ).resolves.toEqual([]);
  });

  it('tells apart a token that Todoist refuses', async () => {
    fetchSpy.mockResolvedValueOnce(
      Response.json(
        {
          error_tag: 'UNAUTHORIZED',
          error_code: 477,
          error: 'Unauthorized',
          http_code: 401,
        },
        { status: 401 },
      ),
    );

    await expect(
      client.getTasksWithLabel('token', 'urgent'),
    ).rejects.toBeInstanceOf(TodoistUnauthorizedError);
  });

  it('reports the message of the other errors of Todoist, never the token', async () => {
    fetchSpy.mockResolvedValueOnce(
      Response.json({ error: 'Forbidden' }, { status: 403 }),
    );

    const error = await client
      .getTasksWithLabel('secret-token', 'urgent')
      .catch((caught: Error) => caught);

    expect((error as Error).message).toBe('Todoist API error 403 (Forbidden)');
    expect((error as Error).message).not.toContain('secret-token');
  });

  it('reports only the status when the error is not JSON', async () => {
    fetchSpy.mockResolvedValueOnce(
      new Response('Bad gateway', { status: 502 }),
    );

    await expect(client.getTasksWithLabel('token', 'urgent')).rejects.toThrow(
      /^Todoist API error 502$/,
    );
  });
});
