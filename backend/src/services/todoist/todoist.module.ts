import { Module, OnModuleInit } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { OauthModule } from '../../oauth/oauth.module';
import { OAuthProviderRegistry } from '../../oauth/providers/oauth-provider.registry';
import { buildTodoistOAuthProvider } from './todoist';
import { TodoistClient } from './todoist.client';

/** Registers the Todoist OAuth provider. */
@Module({
  imports: [ConfigModule, OauthModule],
  providers: [TodoistClient],
  exports: [TodoistClient],
})
export class TodoistModule implements OnModuleInit {
  constructor(
    private readonly config: ConfigService,
    private readonly oauthProviderRegistry: OAuthProviderRegistry,
  ) {}

  onModuleInit(): void {
    const oauthProvider = buildTodoistOAuthProvider(this.config);

    if (oauthProvider) {
      this.oauthProviderRegistry.register(oauthProvider);
    } else {
      this.oauthProviderRegistry.markUnavailable('todoist');
    }
  }
}
