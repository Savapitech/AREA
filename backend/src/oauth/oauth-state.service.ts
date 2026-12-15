import { BadRequestException, Injectable } from '@nestjs/common';
import { OAuthState, type OAuthClient } from './entities/oauth-state.entity';
import { generateState, hashState } from './utils/oauth-crypto';
import { DataSource, MoreThan, Repository } from 'typeorm';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';

const STATE_LIFETIME_MS = 10 * 60 * 1000;

/**
 * Data recovered from a successfully consumed OAuth state.
 */
export interface ConsumedOAuthState {
  userId: string;
  serviceName: string;
  encryptedCodeVerifier: string | null;
  client: OAuthClient;
}

/**
 * Manages pending OAuth authorization requests.
 * States are stored as hashes and can only be consumed once.
 */
@Injectable()
export class OauthStateService {
  constructor(
    @InjectRepository(OAuthState)
    private readonly statesRepository: Repository<OAuthState>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Creates a short-lived authorization state for an AREA user.
   * PKCE verifiers must be encrypted before being passed to this method.
   *
   * @param userId - ID of the authenticated AREA user.
   * @param serviceName - Name of the OAuth provider.
   * @param encryptedCodeVerifier - Encrypted PKCE verifier, if available.
   * @param client - Client surface that started the flow ('web' or 'mobile').
   * @returns The raw state to send to the provider.
   */

  async create(
    userId: string,
    serviceName: string,
    encryptedCodeVerifier: string | null = null,
    client: OAuthClient = 'web',
  ): Promise<string> {
    const state = generateState();

    const pendingState = this.statesRepository.create({
      userId,
      serviceName,
      stateHash: hashState(state),
      codeVerifier: encryptedCodeVerifier,
      client,
      expiresAt: new Date(Date.now() + STATE_LIFETIME_MS),
    });

    await this.statesRepository.save(pendingState);
    return state;
  }

  /**
   * Validates and atomically consumes a pending OAuth authorization state.
   *
   * Uses a PostgreSQL transaction and a pessimistic lock to prevent
   * concurrent requests from consuming the same state.
   *
   * @param state - Raw state returned by the OAuth provider.
   * @param serviceName - Expected OAuth provider.
   * @returns The authorization request associated with the state.
   */
  async consume(
    state: string,
    serviceName: string,
  ): Promise<ConsumedOAuthState> {
    if (!/^[A-Za-z0-9_-]{43}$/.test(state)) {
      throw new BadRequestException('Invalid or expired OAuth state');
    }

    return this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(OAuthState);

      const pending = await repository.findOne({
        where: {
          stateHash: hashState(state),
          serviceName,
          expiresAt: MoreThan(new Date()),
        },
        lock: { mode: 'pessimistic_write' },
      });

      if (!pending) {
        throw new BadRequestException('Invalid or expired OAuth state');
      }

      await repository.remove(pending);
      return {
        userId: pending.userId,
        serviceName: pending.serviceName,
        encryptedCodeVerifier: pending.codeVerifier,
        client: pending.client ?? 'web',
      };
    });
  }

  /**
   * Removes expired authorization requests from the database.
   * Can be called periodically by a scheduled cleanup task.
   */
  async deleteExpired(): Promise<void> {
    await this.statesRepository
      .createQueryBuilder()
      .delete()
      .from(OAuthState)
      .where('expires_at <= NOW()')
      .execute();
  }
}
