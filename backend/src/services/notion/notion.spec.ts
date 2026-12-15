import { Global, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { OAuthProviderRegistry } from '../../oauth/providers/oauth-provider.registry';
import { buildNotionOAuthProvider } from './notion';
import { NotionModule } from './notion.module';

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
