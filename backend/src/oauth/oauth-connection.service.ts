import {
  Injectable,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ServiceSubscription } from '../connections/entities/service-subscription.entity';
import type { OAuthTokens } from './interfaces/oauth-provider.inteface';
import { OAuthTokenCipherService } from './security/oauth-token-cipher.service';
import { OAuthTokenService } from './oauth-token.service';
import { OAuthProviderRegistry } from './providers/oauth-provider.registry';
import { Logger } from '@nestjs/common';
import { OAuthReconnectRequiredException } from './exceptions/oauth-reconnect-required.exception';
import { DataSource } from 'typeorm';
import { OAuthProvider } from './interfaces/oauth-provider.inteface';
import { ServiceConnectionDto } from './dto/service-connection.dto';
import { hasRequiredScopes } from './utils/ouath-scopes';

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
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Creates or updates a user's delegated service connection.
   * Existing refresh tokens are preserved when the provider
   * does not issue a replacement during reconnection.
   */

  async saveTokens(
    userId: string,
    serviceName: string,
    tokens: OAuthTokens,
  ): Promise<void> {
    const existing = await this.subscriptionsRepository.findOne({
      where: { userId, serviceName },
    });

    const provider = this.providerRegistry.get(serviceName);

    if (!hasRequiredScopes(provider, tokens.grantedScopes)) {
      throw new OAuthReconnectRequiredException();
    }

    if (
      provider.requireGrantedScopes &&
      !tokens.refreshToken &&
      (!existing?.refreshToken ||
        !hasRequiredScopes(provider, existing.grantedScopes))
    ) {
      throw new OAuthReconnectRequiredException();
    }

    const encryptedAccessToken = this.tokenCipher.encrypt(tokens.accessToken);

    const encryptedRefreshToken = tokens.refreshToken
      ? this.tokenCipher.encrypt(tokens.refreshToken)
      : undefined;

    if (existing) {
      existing.accessToken = encryptedAccessToken;
      if (encryptedRefreshToken) {
        existing.refreshToken = encryptedRefreshToken;
      }
      existing.expiresAt = tokens.expiresAt;
      existing.reconnectRequired = false;
      existing.grantedScopes = tokens.grantedScopes ?? null;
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
      grantedScopes: tokens.grantedScopes ?? null,
    });

    await this.subscriptionsRepository.save(subscription);
  }

  /**
   * Returns a valid access token for a connected service.
   *
   * Uses a PostgreSQL row lock to serialize concurrent refreshes.
   * Refreshed credentials are updated by subscription ID.
   *
   * @param userId - Authenticated AREA user identifier.
   * @param serviceName - Connected OAuth provider.
   * @returns A valid decrypted access token.
   */
  async getValidAccessToken(userId: string, serviceName: string,): Promise<string> {
    const provider = this.providerRegistry.get(serviceName);
    const connectionName = provider.connectionName ?? serviceName;

    return this.dataSource
      .transaction(async (manager) => {
        const subscription = await manager.findOne(ServiceSubscription, {
          where: { userId, serviceName: connectionName },
          lock: { mode: 'pessimistic_write' },
        });

        if (!subscription) {
          throw new NotFoundException('OAuth service not connected');
        }

        if (subscription.reconnectRequired || !hasRequiredScopes(provider, subscription.grantedScopes)) {
          throw new OAuthReconnectRequiredException();
        }

        if (!subscription.accessToken) {
          throw new ConflictException('OAuth connection has no access token');
        }

        const expirationMarginMs = 60_000;

        const shouldRefresh =
          subscription.expiresAt !== null &&
          subscription.expiresAt.getTime() <= Date.now() + expirationMarginMs;

        if (!shouldRefresh) {
          return this.tokenCipher.decrypt(subscription.accessToken);
        }

        if (!subscription.refreshToken) {
          await manager.update(
            ServiceSubscription,
            { id: subscription.id },
            { reconnectRequired: true },
          );

          return { reconnectRequired: true };
        }

        const refreshToken = this.tokenCipher.decrypt(
          subscription.refreshToken,
        );

        let refreshedTokens: OAuthTokens;
        try {
          refreshedTokens = await this.tokenService.refreshAccessToken(
            provider,
            refreshToken,
          );
        } catch (error: unknown) {
          if (error instanceof OAuthReconnectRequiredException) {
            await manager.update(
              ServiceSubscription,
              { id: subscription.id },
              { reconnectRequired: true },
            );

            return { reconnectRequired: true };
          }
          throw error;
        }

        const accessToken = this.tokenCipher.encrypt(
          refreshedTokens.accessToken,
        );

        const newRefreshToken = refreshedTokens.refreshToken
          ? this.tokenCipher.encrypt(refreshedTokens.refreshToken)
          : subscription.refreshToken;

        const reconnectRequired = !hasRequiredScopes(
          provider,
          refreshedTokens.grantedScopes ?? subscription.grantedScopes,
        );

        await manager.update(
          ServiceSubscription,
          { id: subscription.id },
          {
            accessToken,
            refreshToken: newRefreshToken,
            expiresAt: refreshedTokens.expiresAt,
            ...(refreshedTokens.grantedScopes !== undefined
              ? { grantedScopes: refreshedTokens.grantedScopes }
              : {}),
            reconnectRequired,
          },
        );

        if (reconnectRequired) {
          return { reconnectRequired: true };
        }

        return refreshedTokens.accessToken;
      })
      .then((result) => {
        if (typeof result !== 'string') {
          throw new OAuthReconnectRequiredException();
        }

        return result;
      });
  }

  private readonly logger = new Logger(OAuthConnectionService.name);

  /**
   * Disconnects an OAuth service regardless of remote revocation success.
   *
   * The local subscription is deleted transactionally.
   * Remote revocation is attempted afterward when supported.
   *
   * @param userId - Authenticated AREA user identifier.
   * @param serviceName - Service to disconnect.
   */
  async disconnect(userId: string, serviceName: string): Promise<void> {
    let provider: OAuthProvider | null = null;

    try {
      provider = this.providerRegistry.get(serviceName);
    } catch {
      this.logger.warn(
        `OAuth provider "${serviceName}" is no longer registered`,
      );
    }

    const connectionName = provider?.connectionName ?? serviceName;

    const credentials = await this.dataSource.transaction(async (manager) => {
      const subscription = await manager.findOne(ServiceSubscription, {
        where: { userId, serviceName: connectionName },
        lock: { mode: 'pessimistic_write' },
      });

      if (!subscription) {
        throw new NotFoundException('OAuth service not connected');
      }

      const credentials = {
        accessToken: subscription.accessToken,
        refreshToken: subscription.refreshToken,
      };

      await manager.delete(ServiceSubscription, { id: subscription.id });

      return credentials;
    });

    if (!provider?.revocationUrl && !provider?.revokeToken) {
      return;
    }

    const tokens: Array<{
      value: string;
      type: 'access_token' | 'refresh_token';
    }> = [];

    if (credentials.refreshToken) {
      tokens.push({
        value: credentials.refreshToken,
        type: 'refresh_token',
      });
    }

    if (credentials.accessToken) {
      tokens.push({
        value: credentials.accessToken,
        type: 'access_token',
      });
    }

    for (const token of tokens) {
      try {
        await this.tokenService.revokeToken(
          provider,
          this.tokenCipher.decrypt(token.value),
          token.type,
        );
      } catch {
        this.logger.warn(`Remote OAuth revocation failed for "${serviceName}"`);
      }
    }
  }

  async listConnections(userId: string): Promise<ServiceConnectionDto[]> {
    const subscriptions = await this.subscriptionsRepository.find({
      where: { userId },
      select: { serviceName: true, reconnectRequired: true, grantedScopes: true,},
      order: { serviceName: 'ASC' },
    });

    const byService = new Map(
      subscriptions.map((subscription) => [
        subscription.serviceName,
        subscription,
      ]),
    );

    const available = this.providerRegistry.all().map((service) => {
      const provider = this.providerRegistry.get(service);
      const subscription = byService.get(provider.connectionName ?? service);

      return {
        service,
        connected: subscription !== undefined,
        reconnectRequired: subscription !== undefined &&
          (subscription.reconnectRequired ||
            !hasRequiredScopes(provider, subscription.grantedScopes)),
        available: true,
      };
    });
    const unavailable = this.providerRegistry
      .allUnavailable()
      .map((service) => ({
        service,
        connected: false,
        reconnectRequired: false,
        available: false,
      }));

    return [...available, ...unavailable];
  }

  /**
   * Records that a service refused the access token, so that the user must
   * connect it again. The next calls stop before reaching the service, and the
   * clients show the connection as to be made again. Nothing happens when the
   * user has no connection to this service.
   *
   * @param userId - Authenticated AREA user identifier.
   * @param serviceName - Service that refused the token.
   */
  async markReconnectRequired(
    userId: string,
    serviceName: string,
  ): Promise<void> {
    await this.subscriptionsRepository.update(
      { userId, serviceName },
      { reconnectRequired: true },
    );
  }
}
