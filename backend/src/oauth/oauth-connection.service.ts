import { Injectable , ConflictException, NotFoundException,} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ServiceSubscription } from '../connections/entities/service-subscription.entity';
import type { OAuthTokens } from './interfaces/oauth-provider.inteface';
import { OAuthTokenCipherService } from './security/oauth-token-cipher.service';
import { OAuthTokenService } from './oauth-token.service';
import { OAuthProviderRegistry } from './providers/ouath-provider.registry';
import { Logger } from '@nestjs/common';
import { OAuthReconnectRequiredException } from './exceptions/oauth-reconnect-required.exception';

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
    private readonly tokenService: OAuthTokenService,
    private readonly providerRegistry: OAuthProviderRegistry,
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
      existing.reconnectRequired = false;
      await this.subscriptionsRepository.save(existing);
      return;
    }

    const subscription = this.subscriptionsRepository.create({
      userId,
      serviceName,
      accessToken: encryptedAccessToken,
      refreshToken: encryptedRefreshToken ?? null,
      expiresAt: tokens.expiresAt,
      reconnectRequired: false,
    });

await this.subscriptionsRepository.save(subscription);

    await this.subscriptionsRepository.save(subscription);
  }

  /**
   * Returns a valid access token for a user's connected service.
   *
   * Automatically refreshes tokens expiring within 60 seconds.
   * Expiration and refresh operations remain internal to the backend.
   *
   * @param userId - Authenticated AREA user identifier.
   * @param serviceName - Registered OAuth provider name.
   * @returns A decrypted access token for internal service requests.
   */
  async getValidAccessToken(userId: string, serviceName: string,): Promise<string> {
    const subscription = await this.subscriptionsRepository.findOne({
      where: {userId, serviceName,},
    });

    if (!subscription?.accessToken) {
      throw new NotFoundException('OAuth service not connected');
    }

    if (subscription.reconnectRequired) {
      throw new OAuthReconnectRequiredException();
    }

    const expirationMarginMs = 60_000;
    const shouldRefresh = subscription.expiresAt !== null &&
      subscription.expiresAt.getTime() <= Date.now() + expirationMarginMs;

    if (!shouldRefresh) {
      return this.tokenCipher.decrypt(subscription.accessToken);
    }

    if (!subscription.refreshToken) {
      throw new ConflictException('OAuth connection expired and cannot be refreshed',);
    }

    const provider = this.providerRegistry.get(serviceName);
    const refreshToken = this.tokenCipher.decrypt(subscription.refreshToken,);
    let refreshedTokens: OAuthTokens;

    try {
      refreshedTokens = await this.tokenService.refreshAccessToken(provider,
        refreshToken,);
    } catch (error: unknown) {
      if (error instanceof OAuthReconnectRequiredException) {
        await this.subscriptionsRepository.update({id: subscription.id,},
          {reconnectRequired: true,},);
      }
      throw error;
    }

    await this.saveTokens(userId, serviceName, refreshedTokens,);

    return refreshedTokens.accessToken;
  }

  private readonly logger = new Logger(OAuthConnectionService.name);

  /**
   * Disconnects a user's OAuth service.
   *
   * Attempts remote token revocation when supported.
   * Local credentials are deleted even if remote revocation fails.
   *
   * @param userId - Authenticated AREA user identifier.
   * @param serviceName - Connected OAuth provider name.
   */
  async disconnect(userId: string, serviceName: string,): Promise<void> {
    const subscription = await this.subscriptionsRepository.findOne({
      where: {userId, serviceName,},
    });

    if (!subscription) {
      throw new NotFoundException('OAuth service not connected');
    }

    const provider = this.providerRegistry.get(serviceName);

    if (provider.revocationUrl) {
      const tokens: Array<{value: string; type: 'access_token' | 'refresh_token';}> = [];

      if (subscription.refreshToken) {
        tokens.push({value: subscription.refreshToken,
          type: 'refresh_token',});
      }

      if (subscription.accessToken) {
        tokens.push({value: subscription.accessToken,
          type: 'access_token',});
      }

      for (const token of tokens) {
        try {
          await this.tokenService.revokeToken(provider,
            this.tokenCipher.decrypt(token.value), token.type,);
        } catch {
          this.logger.warn(`Remote OAuth revocation failed for service "${serviceName}"`,);
        }
      }
    }

    await this.subscriptionsRepository.delete({userId, serviceName,});
  }
}
