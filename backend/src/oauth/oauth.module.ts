import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { OauthController } from './oauth.controller';
import { OauthService } from './oauth.service';
import { OAuthState } from './entities/oauth-state.entity';

/**
 * Provides OAuth 2.0 authorization and connection management.
 */

@Module({
  imports: [
    TypeOrmModule.forFeature([OAuthState]),
  ],
  controllers: [OauthController],
  providers: [OauthService]
})
export class OauthModule {}
