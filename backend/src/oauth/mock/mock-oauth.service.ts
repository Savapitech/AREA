import { BadRequestException, Injectable } from "@nestjs/common";
import { randomBytes } from "node:crypto";
import { generateCodeChallenge } from '../utils/oauth-crypto';

const CODE_LIFETIME_MS = 5 * 60 * 1000;

/**
 * Represents a pending authorization code issued by the mock provider.
 */
interface MockAuthorizationCode {
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  expiresAt: number;
}

/**
 * Simulates the authorization code and token endpoints of an OAuth provider.
 *
 * Authorization codes are stored in memory, expire after five minutes
 * and can only be exchanged once.
 *
 * This service must only be available in development and tests.
 */

@Injectable()
export class MockOAuthService {
  private readonly codes = new Map<string, MockAuthorizationCode>();
  /**
   * Issues a temporary authorization code for a valid PKCE request.
   *
   * @param clientId - OAuth client identifier.
   * @param redirectUri - Registered callback URI.
   * @param codeChallenge - PKCE S256 challenge.
   * @returns A random authorization code.
   */
  issueCode(clientId: string, redirectUri: string, codeChallenge: string,): string {
    const code = randomBytes(32).toString('base64url');

    this.codes.set(code, {
      clientId,
      redirectUri,
      codeChallenge,
      expiresAt: Date.now() + CODE_LIFETIME_MS,
    });

    return code;
  }

  /**
   * Exchanges a one-time authorization code for mock OAuth tokens.
   *
   * Validates the client, redirect URI and PKCE verifier.
   * The authorization code is invalidated even if the exchange fails.
   */
  exchangeCode(code: string, clientId: string,
        redirectUri: string, codeVerifier: string,) {
    const authorization = this.codes.get(code);
    this.codes.delete(code);

    if (!authorization || authorization.expiresAt <= Date.now() ||
        authorization.clientId !== clientId || authorization.redirectUri !== redirectUri) {
      throw new BadRequestException('Invalid authorization code');
    }

    if (!/^[A-Za-z0-9_-]{43,128}$/.test(codeVerifier) ||
        generateCodeChallenge(codeVerifier) !== authorization.codeChallenge) {
      throw new BadRequestException('Invalid PKCE verifier');
    }

    return {
      access_token: randomBytes(32).toString('base64url'),
      refresh_token: randomBytes(32).toString('base64url'),
      token_type: 'Bearer',
      expires_in: 3600,
      scope: 'profile email',
    };
  }
}
