import { Module, OnModuleInit } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { OauthModule } from '../../oauth/oauth.module';
import { OAuthProviderRegistry } from '../../oauth/providers/oauth-provider.registry';
import { buildGmailOAuthProvider } from './gmail-oauth.provider';
import { GmailClient } from './gmail.client';

/**
 * Registers the Gmail OAuth provider.
 */
@Module({
  imports: [ConfigModule, OauthModule],
  providers: [GmailClient],
  exports: [GmailClient],
})

export class GmailModule implements OnModuleInit {
  constructor(
    private readonly config: ConfigService,
    private readonly oAuthProviderRegistry: OAuthProviderRegistry,
  ) {}

  onModuleInit(): void {
    const oAuthProvider = buildGmailOAuthProvider(this.config);

    if (oAuthProvider) {
      this.oAuthProviderRegistry.register(oAuthProvider);
    } else {
      this.oAuthProviderRegistry.markUnavailable('gmail');
    }
  }
}
