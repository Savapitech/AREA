import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { OauthController } from './oauth.controller';
import { OauthService } from './oauth.service';
import { OAuthState } from './entities/oauth-state.entity';
import { OAuthTicket } from './entities/oauth-ticket.entity';
import { OauthStateService } from './oauth-state.service';
import { OauthTicketService } from './oauth-ticket.service';
import { OAuthProviderRegistry } from './providers/oauth-provider.registry';
import { AuthModule } from '../auth/auth.module';
import { User } from '../users/entities/user.entity';
import { ServiceSubscription } from '../connections/entities/service-subscription.entity';
import { OAuthTokenService } from './oauth-token.service';
import { OAuthConnectionService } from './oauth-connection.service';
import { OAuthTokenCipherService } from './security/oauth-token-cipher.service';

/**
 * Provides OAuth 2.0 authorization and connection management.
 */

@Module({
  imports: [
    AuthModule,
    TypeOrmModule.forFeature([
      OAuthState,
      OAuthTicket,
      User,
      ServiceSubscription,
    ]),
  ],
  controllers: [OauthController],
  providers: [
    OauthService,
    OauthStateService,
    OauthTicketService,
    OAuthProviderRegistry,
    OAuthTokenService,
    OAuthConnectionService,
    OAuthTokenCipherService,
  ],
  exports: [OAuthConnectionService, OAuthProviderRegistry],
})
export class OauthModule {}
