import { Global, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { NodesModule } from '../../nodes/nodes.module';
import { NodeRegistry } from '../../nodes/node-registry.service';
import { OAuthProviderRegistry } from '../../oauth/providers/oauth-provider.registry';
import { buildDiscordOAuthProvider } from './discord';
import { DiscordClient } from './discord.client';
import { DiscordModule } from './discord.module';
import {
  DiscordMessageKeywordAction,
  DiscordSendMessageReaction,
} from './discord.nodes';
import { GoogleAuthService } from '../../auth/google/google-auth.service';

function requestUrl(input: string | URL | Request): string {
  if (typeof input === 'string') {
    return input;
  }
  if (input instanceof URL) {
    return input.toString();
  }
  return input.url;
}

describe('DiscordClient', () => {
  const originalFetch = global.fetch;
  let client: DiscordClient;
  let fetchSpy: jest.SpiedFunction<typeof fetch>;

  beforeEach(() => {
    global.fetch = originalFetch;
    client = new DiscordClient();
    fetchSpy = jest.spyOn(global, 'fetch');
  });

  afterEach(() => {
    fetchSpy.mockRestore();
    global.fetch = originalFetch;
  });

  it('fetches channel messages with Bot authorization and maps message fields', async () => {
    fetchSpy.mockResolvedValueOnce(
      Response.json([
        {
          id: '123456789012345678',
          channel_id: '987654321098765432',
          content: 'Deploy ready!',
          author: { id: '111', username: 'alice', bot: false },
          timestamp: '2026-12-10T10:00:00.000000+00:00',
        },
        {
          id: '123456789012345679',
          channel_id: '987654321098765432',
          content: 'Automated reply',
          author: { id: '222', username: 'area-bot', bot: true },
          timestamp: '2026-12-10T10:01:00.000000+00:00',
        },
      ]),
    );

    const messages = await client.getChannelMessages(
      'discord-bot-token',
      '987654321098765432',
    );

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [input, init] = fetchSpy.mock.calls[0];
    expect(requestUrl(input)).toBe(
      'https://discord.com/api/v10/channels/987654321098765432/messages?limit=50',
    );
    expect(init?.signal).toBeInstanceOf(AbortSignal);

    const headers = new Headers(init?.headers);
    expect(headers.get('Authorization')).toBe('Bot discord-bot-token');
    expect(headers.get('User-Agent')).toBe('AREA-App');

    expect(messages).toEqual([
      {
        id: '123456789012345678',
        channelId: '987654321098765432',
        content: 'Deploy ready!',
        author: 'alice',
        authorId: '111',
        authorBot: false,
        timestamp: '2026-12-10T10:00:00.000000+00:00',
      },
      {
        id: '123456789012345679',
        channelId: '987654321098765432',
        content: 'Automated reply',
        author: 'area-bot',
        authorId: '222',
        authorBot: true,
        timestamp: '2026-12-10T10:01:00.000000+00:00',
      },
    ]);
  });

  it('clamps the limit parameter between 1 and 100 and encodes channelId', async () => {
    fetchSpy.mockResolvedValueOnce(Response.json([]));
    await client.getChannelMessages('bot-token', 'a/b', 250);

    const [firstInput] = fetchSpy.mock.calls[0];
    expect(requestUrl(firstInput)).toBe(
      'https://discord.com/api/v10/channels/a%2Fb/messages?limit=100',
    );

    fetchSpy.mockResolvedValueOnce(Response.json([]));
    await client.getChannelMessages('bot-token', '987654321098765432', 0);

    const [secondInput] = fetchSpy.mock.calls[1];
    expect(requestUrl(secondInput)).toBe(
      'https://discord.com/api/v10/channels/987654321098765432/messages?limit=1',
    );
  });

  it('preserves Headers instances passed to request while setting Bot auth header', async () => {
    fetchSpy.mockResolvedValueOnce(Response.json({ ok: true }));

    const customHeaders = new Headers({ 'X-Audit-Log-Reason': 'AREA' });
    await (
      client as unknown as {
        request: <T>(
          botToken: string,
          path: string,
          init?: RequestInit,
        ) => Promise<T>;
      }
    ).request('bot-token', '/users/@me', { headers: customHeaders });

    const [, init] = fetchSpy.mock.calls[0];
    const sentHeaders = new Headers(init?.headers);
    expect(sentHeaders.get('X-Audit-Log-Reason')).toBe('AREA');
    expect(sentHeaders.get('Authorization')).toBe('Bot bot-token');
  });

  it('throws a descriptive error on non-2xx Discord responses', async () => {
    fetchSpy.mockResolvedValueOnce(
      new Response('401: Unauthorized', { status: 401 }),
    );

    await expect(
      client.getChannelMessages('bad-token', '987654321098765432'),
    ).rejects.toThrow('Discord API error 401: 401: Unauthorized');
  });

  it('sends a message to a Discord channel via POST /channels/{channelId}/messages', async () => {
    fetchSpy.mockResolvedValueOnce(
      Response.json({
        id: '555666777888999000',
        channel_id: '987654321098765432',
        content: 'Hello from AREA!',
        timestamp: '2026-12-10T10:15:00.000000+00:00',
      }),
    );

    const sent = await client.sendMessage(
      'bot-token',
      '987654321098765432',
      'Hello from AREA!',
    );

    const [input, init] = fetchSpy.mock.calls[0];
    expect(requestUrl(input)).toBe(
      'https://discord.com/api/v10/channels/987654321098765432/messages',
    );
    expect(init?.method).toBe('POST');
    expect(
      JSON.parse(typeof init?.body === 'string' ? init.body : '{}'),
    ).toEqual({
      content: 'Hello from AREA!',
    });
    expect(sent).toEqual({
      id: '555666777888999000',
      channelId: '987654321098765432',
      content: 'Hello from AREA!',
      timestamp: '2026-12-10T10:15:00.000000+00:00',
    });
  });
});

describe('Discord Action nodes', () => {
  const validChannelId = '987654321098765432';

  it('validates channelId and keyword parameters on DiscordMessageKeywordAction', () => {
    const node = new DiscordMessageKeywordAction(
      {} as DiscordClient,
      new ConfigService({ DISCORD_BOT_TOKEN: 'bot-token' }),
    );

    expect(
      node.validate({ channelId: validChannelId, keyword: 'deploy' }),
    ).toEqual([]);

    expect(
      node.validate({ channelId: 'not-a-snowflake', keyword: 'deploy' }).length,
    ).toBeGreaterThan(0);
    expect(
      node.validate({ channelId: '12345', keyword: 'deploy' }).length,
    ).toBeGreaterThan(0);
    expect(
      node.validate({ channelId: '../channels', keyword: 'deploy' }).length,
    ).toBeGreaterThan(0);
    expect(
      node.validate({ channelId: validChannelId, keyword: '   ' }).length,
    ).toBeGreaterThan(0);
  });

  it('returns the exact declared outputKeys on DiscordMessageKeywordAction.execute', async () => {
    const node = new DiscordMessageKeywordAction(
      {} as DiscordClient,
      new ConfigService({ DISCORD_BOT_TOKEN: 'bot-token' }),
    );

    const output = await node.execute({
      config: { channelId: validChannelId, keyword: 'deploy' },
      event: {
        id: '123456789012345678',
        content: 'Please deploy now',
        author: 'alice',
        channelId: validChannelId,
        timestamp: '2026-12-10T10:00:00Z',
      },
      userId: 'user-1',
    });

    expect(Object.keys(output)).toEqual(node.outputKeys);
    expect(output).toEqual({
      id: '123456789012345678',
      content: 'Please deploy now',
      author: 'alice',
      channelId: validChannelId,
      timestamp: '2026-12-10T10:00:00Z',
    });

    const fallback = await node.execute({
      config: { channelId: validChannelId, keyword: 'deploy' },
      userId: 'user-1',
    });
    expect(Object.keys(fallback)).toEqual(node.outputKeys);
  });

  it('polls channel messages, matches keyword case-insensitively, and ignores bot messages', async () => {
    const getChannelMessagesMock = jest.fn().mockResolvedValue([
      {
        id: '101',
        channelId: validChannelId,
        content: 'Time to DEPLOY v2',
        author: 'alice',
        authorId: '1',
        authorBot: false,
        timestamp: '2026-12-10T10:00:00Z',
      },
      {
        id: '102',
        channelId: validChannelId,
        content: 'Bot echoing deploy',
        author: 'area-bot',
        authorId: '2',
        authorBot: true,
        timestamp: '2026-12-10T10:01:00Z',
      },
      {
        id: '103',
        channelId: validChannelId,
        content: 'Unrelated message',
        author: 'bob',
        authorId: '3',
        authorBot: false,
        timestamp: '2026-12-10T10:02:00Z',
      },
    ]);

    const node = new DiscordMessageKeywordAction(
      {
        getChannelMessages: getChannelMessagesMock,
      } as unknown as DiscordClient,
      new ConfigService({ DISCORD_BOT_TOKEN: 'bot-token' }),
    );

    const events = await node.poll({
      config: { channelId: validChannelId, keyword: 'deploy' },
      userId: 'user-1',
    });

    expect(getChannelMessagesMock).toHaveBeenCalledWith(
      'bot-token',
      validChannelId,
    );
    expect(events).toEqual([
      {
        id: '101',
        payload: {
          id: '101',
          content: 'Time to DEPLOY v2',
          author: 'alice',
          channelId: validChannelId,
          timestamp: '2026-12-10T10:00:00Z',
        },
      },
    ]);
  });

  it('throws when DISCORD_BOT_TOKEN is missing during poll', async () => {
    const node = new DiscordMessageKeywordAction(
      {} as DiscordClient,
      new ConfigService({}),
    );

    await expect(
      node.poll({
        config: { channelId: validChannelId, keyword: 'deploy' },
        userId: 'user-1',
      }),
    ).rejects.toThrow('DISCORD_BOT_TOKEN is not configured');
  });
});

describe('Discord REAction nodes', () => {
  const validChannelId = '987654321098765432';

  it('validates and executes DiscordSendMessageReaction using DISCORD_BOT_TOKEN', async () => {
    const sendMessageMock = jest.fn().mockResolvedValue({
      id: '555666777888999000',
      channelId: validChannelId,
      content: 'New issue opened!',
      timestamp: '2026-12-10T10:15:00Z',
    });

    const node = new DiscordSendMessageReaction(
      { sendMessage: sendMessageMock } as unknown as DiscordClient,
      new ConfigService({ DISCORD_BOT_TOKEN: 'bot-token' }),
    );

    expect(
      node.validate({
        channelId: validChannelId,
        content: 'New issue opened!',
      }),
    ).toEqual([]);
    expect(
      node.validate({
        channelId: '{{ trigger.channelId }}',
        content: 'Hello {{ trigger.author }}',
      }),
    ).toEqual([]);
    expect(
      node.validate({
        channelId: 'bad-id',
        content: 'Hello',
      }).length,
    ).toBeGreaterThan(0);
    expect(
      node.validate({
        channelId: validChannelId,
        content: '   ',
      }).length,
    ).toBeGreaterThan(0);
    expect(
      node.validate({
        channelId: validChannelId,
        content: 'a'.repeat(2001),
      }).length,
    ).toBeGreaterThan(0);

    const output = await node.execute({
      config: {
        channelId: validChannelId,
        content: 'New issue opened!',
      },
      userId: 'user-42',
    });

    expect(sendMessageMock).toHaveBeenCalledWith(
      'bot-token',
      validChannelId,
      'New issue opened!',
    );
    expect(Object.keys(output)).toEqual(node.outputKeys);
    expect(output).toEqual({
      id: '555666777888999000',
      channelId: validChannelId,
      content: 'New issue opened!',
      timestamp: '2026-12-10T10:15:00Z',
    });
  });

  it('throws when DISCORD_BOT_TOKEN is missing during execute', async () => {
    const node = new DiscordSendMessageReaction(
      {} as DiscordClient,
      new ConfigService({}),
    );

    await expect(
      node.execute({
        config: { channelId: validChannelId, content: 'Hello' },
        userId: 'user-42',
      }),
    ).rejects.toThrow('DISCORD_BOT_TOKEN is not configured');
  });
});

describe('buildDiscordOAuthProvider', () => {
  it('builds the Discord OAuth provider from DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET, and API_URL', () => {
    const config = new ConfigService({
      DISCORD_CLIENT_ID: 'discord-client-id',
      DISCORD_CLIENT_SECRET: 'discord-client-secret',
      API_URL: 'http://localhost:3000/',
    });

    const provider = buildDiscordOAuthProvider(config);

    expect(provider).toEqual({
      name: 'discord',
      authorizationUrl: 'https://discord.com/oauth2/authorize',
      tokenUrl: 'https://discord.com/api/oauth2/token',
      clientId: 'discord-client-id',
      clientSecret: 'discord-client-secret',
      redirectUri: 'http://localhost:3000/oauth/discord/callback',
      scopes: ['identify', 'bot'],
      supportsPkce: false,
      revokeToken: expect.any(Function),
    });
  });

  it('prefers explicit DISCORD_REDIRECT_URI over API_URL when set', () => {
    const config = new ConfigService({
      DISCORD_CLIENT_ID: 'discord-client-id',
      DISCORD_CLIENT_SECRET: 'discord-client-secret',
      API_URL: 'http://localhost:3000',
      DISCORD_REDIRECT_URI: 'https://area.example.com/oauth/discord/callback',
    });

    const provider = buildDiscordOAuthProvider(config);

    expect(provider?.redirectUri).toBe(
      'https://area.example.com/oauth/discord/callback',
    );
  });

  it('returns null without throwing when Discord credentials are missing or empty', () => {
    const missingBoth = new ConfigService({
      API_URL: 'http://localhost:3000',
    });
    expect(buildDiscordOAuthProvider(missingBoth)).toBeNull();

    const emptySecret = new ConfigService({
      DISCORD_CLIENT_ID: 'discord-client-id',
      DISCORD_CLIENT_SECRET: '   ',
      API_URL: 'http://localhost:3000',
    });
    expect(buildDiscordOAuthProvider(emptySecret)).toBeNull();
  });

  it('revokes Discord tokens via POST /api/oauth2/token/revoke with Basic Auth', async () => {
    const originalFetch = global.fetch;
    const fetchSpy = jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response(null, { status: 200 }));

    try {
      const config = new ConfigService({
        DISCORD_CLIENT_ID: 'discord-client-id',
        DISCORD_CLIENT_SECRET: 'discord-client-secret',
        API_URL: 'http://localhost:3000',
      });

      const provider = buildDiscordOAuthProvider(config);
      expect(provider?.revokeToken).toBeDefined();

      await provider?.revokeToken?.('discord_token_123', 'access_token');
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      const [input, init] = fetchSpy.mock.calls[0];
      expect(requestUrl(input)).toBe(
        'https://discord.com/api/oauth2/token/revoke',
      );
      expect(init?.method).toBe('POST');

      const headers = new Headers(init?.headers);
      const expectedBasic = Buffer.from(
        'discord-client-id:discord-client-secret',
      ).toString('base64');
      expect(headers.get('Authorization')).toBe(`Basic ${expectedBasic}`);
      expect(headers.get('Content-Type')).toBe(
        'application/x-www-form-urlencoded',
      );
      expect(init?.body).toBe(
        'token=discord_token_123&token_type_hint=access_token',
      );
    } finally {
      fetchSpy.mockRestore();
      global.fetch = originalFetch;
    }
  });
});

describe('DiscordModule', () => {
  async function createDiscordTestModule(env: Record<string, string>) {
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
        DiscordModule,
      ],
    }).overrideProvider(GoogleAuthService)
      .useValue({ auth: { handler: jest.fn() } })
      .compile();

    await moduleRef.init();
    return moduleRef;
  }

  it('registers all Discord actions and reactions, exports DiscordClient, and skips OAuth registration when credentials are absent', async () => {
    const moduleRef = await createDiscordTestModule({
      DISCORD_CLIENT_ID: '',
      DISCORD_CLIENT_SECRET: '',
    });

    const registry = moduleRef.get(NodeRegistry);
    expect(registry.get('discord', 'message_with_keyword')).toBeDefined();
    expect(registry.get('discord', 'send_message')).toBeDefined();

    const client = moduleRef.get(DiscordClient);
    expect(client).toBeInstanceOf(DiscordClient);

    const oauthRegistry = moduleRef.get(OAuthProviderRegistry);
    expect(oauthRegistry.all()).not.toContain('discord');
    expect(oauthRegistry.allUnavailable()).toContain('discord');

    await moduleRef.close();
  });

  it('registers the discord OAuth provider in OAuthProviderRegistry when credentials are configured', async () => {
    const moduleRef = await createDiscordTestModule({
      DISCORD_CLIENT_ID: 'discord-client-id',
      DISCORD_CLIENT_SECRET: 'discord-client-secret',
      API_URL: 'http://localhost:3000/',
    });

    const oauthRegistry = moduleRef.get(OAuthProviderRegistry);
    expect(oauthRegistry.all()).toContain('discord');
    expect(oauthRegistry.allUnavailable()).not.toContain('discord');
    expect(oauthRegistry.get('discord')).toEqual({
      name: 'discord',
      authorizationUrl: 'https://discord.com/oauth2/authorize',
      tokenUrl: 'https://discord.com/api/oauth2/token',
      clientId: 'discord-client-id',
      clientSecret: 'discord-client-secret',
      redirectUri: 'http://localhost:3000/oauth/discord/callback',
      scopes: ['identify', 'bot'],
      supportsPkce: false,
      revokeToken: expect.any(Function),
    });

    await moduleRef.close();
  });

  it('boots cleanly without registering OAuth when API_URL is a LAN HTTP IP for mobile testing', async () => {
    const moduleRef = await createDiscordTestModule({
      DISCORD_CLIENT_ID: 'discord-client-id',
      DISCORD_CLIENT_SECRET: 'discord-client-secret',
      API_URL: 'http://192.168.1.10:3000',
    });

    const registry = moduleRef.get(NodeRegistry);
    expect(registry.get('discord', 'message_with_keyword')).toBeDefined();
    expect(registry.get('discord', 'send_message')).toBeDefined();

    const oauthRegistry = moduleRef.get(OAuthProviderRegistry);
    expect(oauthRegistry.all()).not.toContain('discord');
    expect(oauthRegistry.allUnavailable()).toContain('discord');

    await moduleRef.close();
  });
});
