import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ServiceSubscription } from '../connections/entities/service-subscription.entity';
import type { OAuthTokens } from './interfaces/oauth-provider.inteface';
import { OAuthTokenCipherService } from './security/oauth-token-cipher.service';

/**
 * Persists delegated OAuth credentials for AREA users.
 *
 * Tokens are encrypted before storage and are never returned
 * by public API endpoints.
 */
@Injectable()
export class OAuthConnectionService {
  constructor(
    @InjectRepository(ServiceSubscription)
    private readonly subscriptionsRepository: Repository<ServiceSubscription>,
    private readonly tokenCipher: OAuthTokenCipherService,
  ) {}

  /**
   * Creates or updates a user's delegated service connection.
   * Existing refresh tokens are preserved when the provider
   * does not issue a replacement during reconnection.
   */

  async saveTokens(userId: string, serviceName: string, tokens: OAuthTokens) : Promise<void> {
    const existing = await this.subscriptionsRepository.findOne(
      {where : {userId, serviceName,},
      });

    const encryptedAccessToken = this.tokenCipher.encrypt(tokens.accessToken,);

    const encryptedRefreshToken = tokens.refreshToken ?
      this.tokenCipher.encrypt(tokens.refreshToken) : undefined;

    if (existing) {
      existing.accessToken = encryptedAccessToken;
      
      if (encryptedRefreshToken) {
        existing.refreshToken = encryptedRefreshToken;
      }

      existing.expiresAt = tokens.expiresAt;
      await this.subscriptionsRepository.save(existing);
      return;
    }

    const subscription = this.subscriptionsRepository.create({
      userId,
      serviceName,
      accessToken: encryptedAccessToken,
      refreshToken: encryptedRefreshToken ?? null,
      expiresAt: tokens.expiresAt,
    });

    await this.subscriptionsRepository.save(subscription);
  }
}
