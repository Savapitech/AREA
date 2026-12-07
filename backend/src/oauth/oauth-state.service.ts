import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { OAuthState } from './entities/oauth-state.entity';
import { generateState, hashState } from './utils/oauth-crypto';

const STATE_LIFETIME_MS = 10 * 60 * 1000;

/**
 * Data recovered from a successfully consumed OAuth state.
 */
export interface ConsumedOAuthState {
  userId: string;
  serviceName: string;
  encryptedCodeVerifier: string | null;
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
  ) {}

  /**
   * Creates a short-lived authorization state for an AREA user.
   * PKCE verifiers must be encrypted before being passed to this method.
   *
   * @param userId - ID of the authenticated AREA user.
   * @param serviceName - Name of the OAuth provider.
   * @param encryptedCodeVerifier - Encrypted PKCE verifier, if available.
   * @returns The raw state to send to the provider.
   */

  async create(userId: string, serviceName: string,
        encryptedCodeVerifier: string | null = null) : Promise<string> {
    const state = generateState();

    const pendingState = this.statesRepository.create({userId, serviceName,
      stateHash: hashState(state),
      codeVerifier: encryptedCodeVerifier,
      expiresAt: new Date(Date.now() + STATE_LIFETIME_MS),
    });

    await this.statesRepository.save(pendingState);
    return state;
  }

    /**
   * Validates and atomically consumes a pending authorization state.
   * Expired, unknown and previously consumed states are rejected.
   *
   * @param state - Raw state returned by the OAuth provider.
   * @param serviceName - Expected OAuth provider.
   * @returns The authorization request associated with the state.
   */

  async consume(state: string, serviceName: string,) : Promise<ConsumedOAuthState> {
    if (!/^[A-Za-z0-9_-]{43}$/.test(state)) {
      throw new BadRequestException('Invalid or expired OAuth state');
    }

    const result = await this.statesRepository.createQueryBuilder()
      .delete().from(OAuthState).where('state_hash = :stateHash', {stateHash: hashState(state),})
      .andWhere('service_name = :serviceName', { serviceName }).andWhere('expires_at > NOW()')
      .returning(['user_id', 'service_name', 'code_verifier']).execute();

    if (result.affected !== 1) {
      throw new BadRequestException("Invalid or expired Oauth state");
    }

    const row = result.raw[0] as {
      user_id: string,
      service_name: string,
      code_verifier: string | null,
    };

    return {
      userId: row.user_id,
      serviceName: row.service_name,
      encryptedCodeVerifier: row.code_verifier,
    };
  }

  /**
   * Removes expired authorization requests from the database.
   * Can be called periodically by a scheduled cleanup task.
   */
  async deleteExpired(): Promise<void> {
    await this.statesRepository.createQueryBuilder().delete()
      .from(OAuthState).where('expires_at <= NOW()').execute();
  }  
}
