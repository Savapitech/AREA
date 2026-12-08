import { Injectable , BadGatewayException, ConflictException, NotFoundException,} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ServiceSubscription } from '../connections/entities/service-subscription.entity';
import type { OAuthTokens } from './interfaces/oauth-provider.inteface';
import { OAuthTokenCipherService } from './security/oauth-token-cipher.service';
import { OAuthTokenService } from './oauth-token.service';
import { OAuthProviderRegistry } from './providers/ouath-provider.registry';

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
    const refreshedTokens = await this.tokenService.refreshAccessToken(provider, refreshToken);

    await this.saveTokens(userId, serviceName, refreshedTokens,);

    return refreshedTokens.accessToken;
  }

  /**
   * Disconnects a user's OAuth service.
   *
   * Attempts provider-side revocation before removing local credentials.
   * If revocation fails, the local connection is preserved so that
   * the operation can be retried.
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
      if (subscription.refreshToken) {
        const refreshToken = this.tokenCipher.decrypt(subscription.refreshToken,);

        await this.tokenService.revokeToken(provider, refreshToken,'refresh_token',);
      }

      if (subscription.accessToken) {
        const accessToken = this.tokenCipher.decrypt(subscription.accessToken,);

        await this.tokenService.revokeToken(provider, accessToken, 'access_token',);
      }
    }

    await this.subscriptionsRepository.remove(subscription);
  }
}
