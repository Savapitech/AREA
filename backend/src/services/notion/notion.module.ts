import { Module, OnModuleInit } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { OauthModule } from '../../oauth/oauth.module';
import { OAuthProviderRegistry } from '../../oauth/providers/oauth-provider.registry';
import { buildNotionOAuthProvider } from './notion';
import { NotionClient } from './notion.client';
import { NodeRegistry } from '../../nodes/node-registry.service';
import {
  NotionPageAddedAction,
  NotionCreatePageReaction,
  NotionAppendContentReaction,
} from './notion.nodes';

/** Registers the Notion node types and OAuth provider, and exposes the Notion API client. */
@Module({
  imports: [ConfigModule, OauthModule],
  providers: [
    NotionClient,
    NotionPageAddedAction,
    NotionCreatePageReaction,
    NotionAppendContentReaction,
  ],
  exports: [NotionClient],
})
export class NotionModule implements OnModuleInit {
  constructor(
    private readonly config: ConfigService,
    private readonly oauthProviderRegistry: OAuthProviderRegistry,
    private readonly registry: NodeRegistry,
    private readonly pageAdded: NotionPageAddedAction,
    private readonly createPage: NotionCreatePageReaction,
    private readonly appendContent: NotionAppendContentReaction,
  ) {}

  onModuleInit(): void {
    this.registry.register(this.pageAdded);
    this.registry.register(this.createPage);
    this.registry.register(this.appendContent);
    const oauthProvider = buildNotionOAuthProvider(this.config);

    if (oauthProvider) {
      this.oauthProviderRegistry.register(oauthProvider);
    } else {
      this.oauthProviderRegistry.markUnavailable('notion');
    }
  }
}
