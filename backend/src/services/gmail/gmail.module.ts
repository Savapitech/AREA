import { Module, OnModuleInit } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { OauthModule } from '../../oauth/oauth.module';
import { OAuthProviderRegistry } from '../../oauth/providers/oauth-provider.registry';
import { buildGmailOAuthProvider } from './gmail-oauth.provider';
import { GmailClient } from './gmail.client';
import { GmailMailReceivedAction, GmailMailWithAttachmentAction,
GmailSendMailReaction} from './gmail.nodes';
import { NodeRegistry } from '../../nodes/node-registry.service';

/**
 * Registers the Gmail OAuth provider.
 */
@Module({
  imports: [ConfigModule, OauthModule],
  providers: [
    GmailClient,
    GmailMailReceivedAction,
    GmailMailWithAttachmentAction,
    GmailSendMailReaction,
  ],
  exports: [GmailClient],
})

export class GmailModule implements OnModuleInit {
  constructor(
    private readonly config: ConfigService,
    private readonly oAuthProviderRegistry: OAuthProviderRegistry,
    private readonly registry: NodeRegistry,
    private readonly mailReceived: GmailMailReceivedAction,
    private readonly mailWithAttachmentAction: GmailMailWithAttachmentAction,
    private readonly sendMail: GmailSendMailReaction,
  ) {}

  onModuleInit(): void {
    const oAuthProvider = buildGmailOAuthProvider(this.config);
    this.registry.register(this.mailReceived);
    this.registry.register(this.mailWithAttachmentAction);
    this.registry.register(this.sendMail);

    if (oAuthProvider) {
      this.oAuthProviderRegistry.register(oAuthProvider);
    } else {
      this.oAuthProviderRegistry.markUnavailable('gmail');
    }
  }
}
