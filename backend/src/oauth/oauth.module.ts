import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { OauthController } from './oauth.controller';
import { OauthService } from './oauth.service';
import { OAuthState } from './entities/oauth-state.entity';
import { OauthStateService } from './oauth-state.service';
import { OAuthProviderRegistry } from './providers/ouath-provider.registry';
import { AuthModule } from '../auth/auth.module';
import { User } from '../users/entities/user.entity';
import { MockOAuthController } from './mock/mock-oauth.controller';
import { MockOAuthService } from './mock/mock-oauth.service';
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
    TypeOrmModule.forFeature([OAuthState, User, ServiceSubscription]),
  ],
  controllers: [
    OauthController,
    MockOAuthController
  ],
  providers: [
    OauthService,
    OauthStateService,
    OAuthProviderRegistry,
    MockOAuthService,
    OAuthTokenService,
    OAuthConnectionService,
    OAuthTokenCipherService,
  ],
})
export class OauthModule {}
