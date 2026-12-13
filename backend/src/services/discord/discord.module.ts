import { Module, OnModuleInit } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { NodeRegistry } from '../../nodes/node-registry.service';
import { OauthModule } from '../../oauth/oauth.module';
import { OAuthProviderRegistry } from '../../oauth/providers/oauth-provider.registry';
import { buildDiscordOAuthProvider } from './discord';
import { DiscordClient } from './discord.client';
import {
  DiscordMessageKeywordAction,
  DiscordSendMessageReaction,
} from './discord.nodes';

/** Registers the Discord node types, OAuth provider, and exposes the Discord API client. */
@Module({
  imports: [ConfigModule, OauthModule],
  providers: [
    DiscordClient,
    DiscordMessageKeywordAction,
    DiscordSendMessageReaction,
  ],
  exports: [DiscordClient],
})
export class DiscordModule implements OnModuleInit {
  constructor(
    private readonly config: ConfigService,
    private readonly oauthProviderRegistry: OAuthProviderRegistry,
    private readonly registry: NodeRegistry,
    private readonly messageKeyword: DiscordMessageKeywordAction,
    private readonly sendMessage: DiscordSendMessageReaction,
  ) {}

  onModuleInit(): void {
    this.registry.register(this.messageKeyword);
    this.registry.register(this.sendMessage);

    const oauthProvider = buildDiscordOAuthProvider(this.config);
    if (oauthProvider) {
      this.oauthProviderRegistry.register(oauthProvider);
    } else {
      this.oauthProviderRegistry.markUnavailable('discord');
    }
  }
}
