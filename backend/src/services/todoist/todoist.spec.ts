import { Global, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { OAuthProviderRegistry } from '../../oauth/providers/oauth-provider.registry';
import { buildTodoistOAuthProvider } from './todoist';
import { TodoistModule } from './todoist.module';
import { TodoistClient, TodoistUnauthorizedError } from './todoist.client';
import { NodeRegistry } from '../../nodes/node-registry.service';
import { NodesModule } from '../../nodes/nodes.module';
import { OAuthConnectionService } from '../../oauth/oauth-connection.service';
import {
  TodoistTaskCompletedAction,
  TodoistTaskCreatedAction,
  TodoistCompleteTaskReaction,
  TodoistCreateTaskReaction,
} from './todoist.nodes';

import { OAuthReconnectRequiredException } from '../../oauth/exceptions/oauth-reconnect-required.exception';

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

describe('Todoist Action nodes', () => {
  const getTasksWithLabel = jest.fn();
  const getCompletedTasks = jest.fn();
  const getValidAccessToken = jest.fn();
  const client = {
    getTasksWithLabel,
    getCompletedTasks,
  } as unknown as TodoistClient;
  const oauth = { getValidAccessToken } as unknown as OAuthConnectionService;
  const taskCreated = new TodoistTaskCreatedAction(client, oauth);
  const taskCompleted = new TodoistTaskCompletedAction(client, oauth);

  const task = {
    id: '6XGgmFVcrG5RRjVr',
    content: 'Buy milk',
    description: 'Two liters',
    labels: ['urgent', 'home'],
    addedAt: '2026-12-22T09:00:00Z',
    completedAt: '2026-12-22T10:30:00Z',
    url: 'https://app.todoist.com/app/task/6XGgmFVcrG5RRjVr',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    getValidAccessToken.mockResolvedValue('todoist-token');
  });

  describe('task_created', () => {
    it.each([['urgent'], ['@urgent'], [' work_home '], ['a'.repeat(100)]])(
      'accepts the label %j',
      (label) => {
        expect(taskCreated.validate({ label })).toEqual([]);
      },
    );

    it.each([
      ['missing', {}],
      ['empty', { label: '' }],
      ['blank', { label: '   ' }],
      ['only an @', { label: '@' }],
      ['too long', { label: 'a'.repeat(101) }],
      ['a number', { label: 42 }],
      ['given with an unknown parameter', { label: 'urgent', color: 'red' }],
    ])('rejects a label that is %s', (_, config) => {
      expect(taskCreated.validate(config).length).toBeGreaterThan(0);
    });

    it('returns the exact declared outputKeys with consistent types', async () => {
      const output = await taskCreated.execute({
        config: { label: 'urgent' },
        event: {
          id: task.id,
          content: task.content,
          description: task.description,
          labels: 'urgent, home',
          url: task.url,
          addedAt: task.addedAt,
        },
        userId: 'user-1',
      });

      expect(Object.keys(output)).toEqual(taskCreated.outputKeys);
      expect(output).toEqual({
        id: task.id,
        content: 'Buy milk',
        description: 'Two liters',
        labels: 'urgent, home',
        url: task.url,
        addedAt: task.addedAt,
      });

      const fallback = await taskCreated.execute({
        config: { label: 'urgent' },
        userId: 'user-1',
      });

      expect(Object.keys(fallback)).toEqual(taskCreated.outputKeys);
      expect(fallback.content).toBe('');
    });

    it('polls the tasks with the label, with the Todoist token of the user', async () => {
      getTasksWithLabel.mockResolvedValue([task]);

      const events = await taskCreated.poll({
        config: { label: 'urgent' },
        userId: 'user-1',
      });

      expect(getValidAccessToken).toHaveBeenCalledWith('user-1', 'todoist');
      expect(getTasksWithLabel).toHaveBeenCalledWith('todoist-token', 'urgent');
      expect(events).toEqual([
        {
          id: task.id,
          payload: {
            id: task.id,
            content: 'Buy milk',
            description: 'Two liters',
            labels: 'urgent, home',
            url: task.url,
            addedAt: task.addedAt,
          },
        },
      ]);
    });

    it('reads a label written with the @ of Todoist as the label itself', async () => {
      getTasksWithLabel.mockResolvedValue([]);

      await taskCreated.poll({
        config: { label: ' @urgent ' },
        userId: 'user-1',
      });

      expect(getTasksWithLabel).toHaveBeenCalledWith('todoist-token', 'urgent');
    });

    it('refuses a blank label before asking for a token', async () => {
      await expect(
        taskCreated.poll({ config: { label: '@' }, userId: 'user-1' }),
      ).rejects.toThrow('Invalid Todoist label');

      expect(getValidAccessToken).not.toHaveBeenCalled();
      expect(getTasksWithLabel).not.toHaveBeenCalled();
    });

    it('does not call Todoist when the user is not connected', async () => {
      getValidAccessToken.mockRejectedValue(new Error('not connected'));

      await expect(
        taskCreated.poll({ config: { label: 'urgent' }, userId: 'user-1' }),
      ).rejects.toThrow('not connected');

      expect(getTasksWithLabel).not.toHaveBeenCalled();
    });
  });

  describe('task_completed', () => {
    it('takes no parameter', () => {
      expect(taskCompleted.validate({})).toEqual([]);
      expect(
        taskCompleted.validate({ label: 'urgent' }).length,
      ).toBeGreaterThan(0);
    });

    it('returns the exact declared outputKeys with consistent types', async () => {
      const output = await taskCompleted.execute({
        config: {},
        event: {
          id: task.id,
          content: task.content,
          description: task.description,
          labels: 'urgent, home',
          url: task.url,
          completedAt: task.completedAt,
        },
        userId: 'user-1',
      });

      expect(Object.keys(output)).toEqual(taskCompleted.outputKeys);
      expect(output.completedAt).toBe(task.completedAt);

      const fallback = await taskCompleted.execute({
        config: {},
        userId: 'user-1',
      });

      expect(Object.keys(fallback)).toEqual(taskCompleted.outputKeys);
      expect(fallback.completedAt).toBe('');
    });

    it('polls the tasks completed during the last 24 hours', async () => {
      getCompletedTasks.mockResolvedValue([task]);

      const before = Date.now();
      const events = await taskCompleted.poll({ config: {}, userId: 'user-1' });
      const after = Date.now();

      expect(getValidAccessToken).toHaveBeenCalledWith('user-1', 'todoist');

      const [token, since, until] = getCompletedTasks.mock.calls[0] as [
        string,
        Date,
        Date,
      ];

      expect(token).toBe('todoist-token');
      expect(until.getTime()).toBeGreaterThanOrEqual(before);
      expect(until.getTime()).toBeLessThanOrEqual(after);
      expect(until.getTime() - since.getTime()).toBe(24 * 60 * 60 * 1000);
      expect(events).toEqual([
        {
          id: `${task.id}:${task.completedAt}`,
          payload: {
            id: task.id,
            content: 'Buy milk',
            description: 'Two liters',
            labels: 'urgent, home',
            url: task.url,
            completedAt: task.completedAt,
          },
        },
      ]);
    });

    it('gives a new event id each time a recurring task is completed', async () => {
      getCompletedTasks.mockResolvedValue([
        { ...task, completedAt: '2026-12-21T10:30:00Z' },
        { ...task, completedAt: '2026-12-22T10:30:00Z' },
      ]);

      const events = await taskCompleted.poll({ config: {}, userId: 'user-1' });

      expect(new Set(events.map((event) => event.id)).size).toBe(2);
    });

    it('does not call Todoist when the user is not connected', async () => {
      getValidAccessToken.mockRejectedValue(new Error('not connected'));

      await expect(
        taskCompleted.poll({ config: {}, userId: 'user-1' }),
      ).rejects.toThrow('not connected');

      expect(getCompletedTasks).not.toHaveBeenCalled();
    });
  });
});

describe('Todoist reaction nodes', () => {
  const createTask = jest.fn();
  const closeTask = jest.fn();
  const getValidAccessToken = jest.fn();
  const client = { createTask, closeTask } as unknown as TodoistClient;
  const oauth = { getValidAccessToken } as unknown as OAuthConnectionService;
  const createTaskNode = new TodoistCreateTaskReaction(client, oauth);
  const completeTaskNode = new TodoistCompleteTaskReaction(client, oauth);

  const TASK_ID = '6XGgmFVcrG5RRjVr';

  beforeEach(() => {
    jest.clearAllMocks();
    getValidAccessToken.mockResolvedValue('todoist-token');
    createTask.mockResolvedValue({
      id: TASK_ID,
      content: 'Buy milk',
      description: '',
      labels: [],
      addedAt: '',
      completedAt: '',
      url: `https://app.todoist.com/app/task/${TASK_ID}`,
    });
    closeTask.mockResolvedValue(undefined);
  });

  describe('create_task', () => {
    it('accepts a content, with or without a description', () => {
      expect(createTaskNode.validate({ content: 'Buy milk' })).toEqual([]);
      expect(
        createTaskNode.validate({
          content: 'Buy milk',
          description: 'Two liters',
        }),
      ).toEqual([]);
    });

    it('accepts key paths in the content and in the description', () => {
      expect(
        createTaskNode.validate({
          content: '{{ trigger.subject }}',
          description: 'From {{ trigger.from }}',
        }),
      ).toEqual([]);
    });

    it.each([
      ['a missing content', {}],
      ['an empty content', { content: '' }],
      ['a blank content', { content: '   ' }],
      ['a content that is a number', { content: 42 }],
      ['a description that is a number', { content: 'Hi', description: 42 }],
      ['an unknown parameter', { content: 'Hi', priority: 4 }],
    ])('rejects %s', (_, config) => {
      expect(createTaskNode.validate(config).length).toBeGreaterThan(0);
    });

    it('creates the task with the Todoist token of the user', async () => {
      const output = await createTaskNode.execute({
        config: { content: 'Buy milk', description: 'Two liters' },
        userId: 'user-1',
      });

      expect(getValidAccessToken).toHaveBeenCalledWith('user-1', 'todoist');
      expect(createTask).toHaveBeenCalledWith(
        'todoist-token',
        'Buy milk',
        'Two liters',
      );
      expect(Object.keys(output)).toEqual(createTaskNode.outputKeys);
      expect(output).toEqual({
        id: TASK_ID,
        content: 'Buy milk',
        url: `https://app.todoist.com/app/task/${TASK_ID}`,
      });
    });

    it('creates a task without description', async () => {
      await createTaskNode.execute({
        config: { content: 'Buy milk' },
        userId: 'user-1',
      });

      expect(createTask).toHaveBeenCalledWith('todoist-token', 'Buy milk', '');
    });

    it('refuses a content that is blank once its key paths are replaced', async () => {
      await expect(
        createTaskNode.execute({ config: { content: '  ' }, userId: 'user-1' }),
      ).rejects.toThrow('content must not be blank');

      expect(getValidAccessToken).not.toHaveBeenCalled();
      expect(createTask).not.toHaveBeenCalled();
    });

    it('does not create a task when the user is not connected', async () => {
      getValidAccessToken.mockRejectedValue(new Error('not connected'));

      await expect(
        createTaskNode.execute({ config: { content: 'Hi' }, userId: 'user-1' }),
      ).rejects.toThrow('not connected');

      expect(createTask).not.toHaveBeenCalled();
    });
  });

  describe('complete_task', () => {
    it.each([[TASK_ID], ['2995104339'], ['{{ reaction_1.id }}']])(
      'accepts the task ID %j',
      (taskId) => {
        expect(completeTaskNode.validate({ taskId })).toEqual([]);
      },
    );

    it.each([
      ['missing', {}],
      ['empty', { taskId: '' }],
      ['a path', { taskId: '../projects' }],
      ['made of several words', { taskId: 'buy milk' }],
      ['too long', { taskId: 'a'.repeat(65) }],
      ['a number', { taskId: 42 }],
      ['given with an unknown parameter', { taskId: TASK_ID, force: true }],
    ])('rejects a task ID that is %s', (_, config) => {
      expect(completeTaskNode.validate(config).length).toBeGreaterThan(0);
    });

    it('completes the task with the Todoist token of the user', async () => {
      const output = await completeTaskNode.execute({
        config: { taskId: TASK_ID },
        userId: 'user-1',
      });

      expect(getValidAccessToken).toHaveBeenCalledWith('user-1', 'todoist');
      expect(closeTask).toHaveBeenCalledWith('todoist-token', TASK_ID);
      expect(Object.keys(output)).toEqual(completeTaskNode.outputKeys);
      expect(output).toEqual({ id: TASK_ID });
    });

    it('refuses an invalid task ID before asking for a token', async () => {
      await expect(
        completeTaskNode.execute({
          config: { taskId: '../projects' },
          userId: 'user-1',
        }),
      ).rejects.toThrow('Invalid Todoist task ID');

      expect(getValidAccessToken).not.toHaveBeenCalled();
      expect(closeTask).not.toHaveBeenCalled();
    });

    it('does not complete anything when the user is not connected', async () => {
      getValidAccessToken.mockRejectedValue(new Error('not connected'));

      await expect(
        completeTaskNode.execute({
          config: { taskId: TASK_ID },
          userId: 'user-1',
        }),
      ).rejects.toThrow('not connected');

      expect(closeTask).not.toHaveBeenCalled();
    });
  });
});

describe('Todoist nodes and a token that Todoist refuses', () => {
  const getTasksWithLabel = jest.fn();
  const getCompletedTasks = jest.fn();
  const createTask = jest.fn();
  const closeTask = jest.fn();
  const getValidAccessToken = jest.fn();
  const markReconnectRequired = jest.fn();
  const client = {
    getTasksWithLabel,
    getCompletedTasks,
    createTask,
    closeTask,
  } as unknown as TodoistClient;
  const oauth = {
    getValidAccessToken,
    markReconnectRequired,
  } as unknown as OAuthConnectionService;

  const taskCreated = new TodoistTaskCreatedAction(client, oauth);
  const taskCompleted = new TodoistTaskCompletedAction(client, oauth);
  const createTaskNode = new TodoistCreateTaskReaction(client, oauth);
  const completeTaskNode = new TodoistCompleteTaskReaction(client, oauth);

  const calls: [string, () => Promise<unknown>][] = [
    [
      'task_created',
      () => taskCreated.poll({ config: { label: 'urgent' }, userId: 'user-1' }),
    ],
    [
      'task_completed',
      () => taskCompleted.poll({ config: {}, userId: 'user-1' }),
    ],
    [
      'create_task',
      () =>
        createTaskNode.execute({ config: { content: 'Hi' }, userId: 'user-1' }),
    ],
    [
      'complete_task',
      () =>
        completeTaskNode.execute({
          config: { taskId: 'task-1' },
          userId: 'user-1',
        }),
    ],
  ];

  const clientCalls = [
    getTasksWithLabel,
    getCompletedTasks,
    createTask,
    closeTask,
  ];

  beforeEach(() => {
    jest.clearAllMocks();
    getValidAccessToken.mockResolvedValue('todoist-token');
    markReconnectRequired.mockResolvedValue(undefined);
  });

  it.each(calls)(
    '%s marks the connection to be made again',
    async (_, call) => {
      for (const clientCall of clientCalls) {
        clientCall.mockRejectedValue(new TodoistUnauthorizedError());
      }

      await expect(call()).rejects.toBeInstanceOf(
        OAuthReconnectRequiredException,
      );
      expect(markReconnectRequired).toHaveBeenCalledWith('user-1', 'todoist');
    },
  );

  it.each(calls)(
    '%s leaves the connection alone for any other error',
    async (_, call) => {
      for (const clientCall of clientCalls) {
        clientCall.mockRejectedValue(new Error('boom'));
      }

      await expect(call()).rejects.toThrow('boom');
      expect(markReconnectRequired).not.toHaveBeenCalled();
    },
  );

  it.each(calls)(
    '%s stops before Todoist once the connection must be made again',
    async (_, call) => {
      getValidAccessToken.mockRejectedValue(
        new OAuthReconnectRequiredException(),
      );

      await expect(call()).rejects.toBeInstanceOf(
        OAuthReconnectRequiredException,
      );
      for (const clientCall of clientCalls) {
        expect(clientCall).not.toHaveBeenCalled();
      }
      expect(markReconnectRequired).not.toHaveBeenCalled();
    },
  );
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
        NodesModule,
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
    expect(
      moduleRef.get(NodeRegistry).get('todoist', 'task_created'),
    ).toBeDefined();
    expect(
      moduleRef.get(NodeRegistry).get('todoist', 'task_completed'),
    ).toBeDefined();
    expect(
      moduleRef.get(NodeRegistry).get('todoist', 'create_task'),
    ).toBeDefined();
    expect(
      moduleRef.get(NodeRegistry).get('todoist', 'complete_task'),
    ).toBeDefined();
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

  describe('createTask', () => {
    it('creates a task, with Bearer authorization, and returns it', async () => {
      fetchSpy.mockResolvedValueOnce(
        Response.json({
          id: '6XGgmFVcrG5RRjVr',
          content: 'Buy milk',
          description: 'Two liters',
          labels: [],
          added_at: '2026-12-22T09:00:00Z',
        }),
      );

      const task = await client.createTask('token', 'Buy milk', 'Two liters');

      expect(task).toEqual({
        id: '6XGgmFVcrG5RRjVr',
        content: 'Buy milk',
        description: 'Two liters',
        labels: [],
        addedAt: '2026-12-22T09:00:00Z',
        completedAt: '',
        url: 'https://app.todoist.com/app/task/6XGgmFVcrG5RRjVr',
      });

      const [url, init] = fetchSpy.mock.calls[0];
      const headers = new Headers(init?.headers);

      expect(url).toBe('https://api.todoist.com/api/v1/tasks');
      expect(init?.method).toBe('POST');
      expect(headers.get('Authorization')).toBe('Bearer token');
      expect(headers.get('Content-Type')).toBe('application/json');
      expect(JSON.parse(init?.body as string)).toEqual({
        content: 'Buy milk',
        description: 'Two liters',
      });
    });

    it('sends no description when there is none', async () => {
      fetchSpy.mockResolvedValueOnce(Response.json({ id: 'task-1' }));

      await client.createTask('token', 'Buy milk');

      expect(JSON.parse(fetchSpy.mock.calls[0][1]?.body as string)).toEqual({
        content: 'Buy milk',
      });
    });

    it('sends the content as it is', async () => {
      fetchSpy.mockResolvedValueOnce(Response.json({ id: 'task-1' }));

      await client.createTask('token', '**bold** {{ not.a.key }}');

      expect(
        JSON.parse(fetchSpy.mock.calls[0][1]?.body as string).content,
      ).toBe('**bold** {{ not.a.key }}');
    });

    it('tells apart a token that Todoist refuses', async () => {
      fetchSpy.mockResolvedValueOnce(
        Response.json({ error: 'Unauthorized' }, { status: 401 }),
      );

      await expect(client.createTask('token', 'Hi')).rejects.toBeInstanceOf(
        TodoistUnauthorizedError,
      );
    });

    it('reports the message of an error of Todoist', async () => {
      fetchSpy.mockResolvedValueOnce(
        Response.json({ error: 'Content is too long' }, { status: 400 }),
      );

      await expect(client.createTask('token', 'Hi')).rejects.toThrow(
        'Todoist API error 400 (Content is too long)',
      );
    });
  });

  describe('closeTask', () => {
    it('completes a task, whatever the answer is empty or null', async () => {
      fetchSpy
        .mockResolvedValueOnce(new Response(null, { status: 204 }))
        .mockResolvedValueOnce(Response.json(null));

      await expect(
        client.closeTask('token', '6XGgmFVcrG5RRjVr'),
      ).resolves.toBeUndefined();
      await expect(
        client.closeTask('token', '6XGgmFVcrG5RRjVr'),
      ).resolves.toBeUndefined();

      const [url, init] = fetchSpy.mock.calls[0];

      expect(url).toBe(
        'https://api.todoist.com/api/v1/tasks/6XGgmFVcrG5RRjVr/close',
      );
      expect(init?.method).toBe('POST');
      expect(new Headers(init?.headers).get('Authorization')).toBe(
        'Bearer token',
      );
    });

    it('encodes the task ID in the path', async () => {
      fetchSpy.mockResolvedValueOnce(new Response(null, { status: 204 }));

      await client.closeTask('token', 'a/b?c');

      expect(fetchSpy.mock.calls[0][0]).toBe(
        'https://api.todoist.com/api/v1/tasks/a%2Fb%3Fc/close',
      );
    });

    it('reports the error when the task cannot be completed', async () => {
      fetchSpy.mockResolvedValueOnce(
        Response.json({ error: 'Task not found' }, { status: 404 }),
      );

      await expect(client.closeTask('token', 'task-1')).rejects.toThrow(
        'Todoist API error 404 (Task not found)',
      );
    });
  });
});
