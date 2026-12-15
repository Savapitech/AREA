import { Module, OnModuleInit } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { OauthModule } from '../../oauth/oauth.module';
import { OAuthProviderRegistry } from '../../oauth/providers/oauth-provider.registry';
import { buildNotionOAuthProvider } from './notion';
import { NotionClient } from './notion.client';

/** Registers the Notion OAuth provider. */
@Module({
  imports: [ConfigModule, OauthModule],
  providers: [NotionClient],
  exports: [NotionClient],
})
export class NotionModule implements OnModuleInit {
  constructor(
    private readonly config: ConfigService,
    private readonly oauthProviderRegistry: OAuthProviderRegistry,
  ) {}

  onModuleInit(): void {
    const oauthProvider = buildNotionOAuthProvider(this.config);

    if (oauthProvider) {
      this.oauthProviderRegistry.register(oauthProvider);
    } else {
      this.oauthProviderRegistry.markUnavailable('notion');
    }
  }
}
