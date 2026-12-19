import { Global, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { OAuthProviderRegistry } from '../../oauth/providers/oauth-provider.registry';
import { buildTodoistOAuthProvider } from './todoist';
import { TodoistModule } from './todoist.module';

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
