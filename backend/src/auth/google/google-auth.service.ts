import { Injectable, UnauthorizedException } from "@nestjs/common";
import { createGoogleAuth } from "./google-auth.config";
import { ConfigService } from "@nestjs/config";
import { fromNodeHeaders } from 'better-auth/node';
import type { Request } from 'express';

export interface GoogleIdentity {
  providerUserId: string;
  email: string;
}

/**
 * Provides the Better Auth instance used for Google sign-in.
 *
 * AREA users, external identities, and JWTs remain managed by the
 * existing authentication system.
 */
@Injectable()
export class GoogleAuthService {
  readonly auth: ReturnType<typeof createGoogleAuth>;
 
  /**
   * Reads and validates the Google authentication configuration.
   *
   * @param config - Application configuration service.
   * @throws Error When a required setting is missing or the secret is too short.
   */
  constructor(config: ConfigService) {
    const apiUrl = config.getOrThrow<string>('API_URL');
    const frontUrl = config.getOrThrow<string>('FRONTEND_URL');
    const secret = config.getOrThrow<string>('BETTER_AUTH_SECRET');
    const clientId = config.getOrThrow<string>('GOOGLE_CLIENT_ID');
    const clientSecret = config.getOrThrow<string>('GOOGLE_CLIENT_SECRET');

    if (!apiUrl || !frontUrl || !clientId || !clientSecret ||
        !secret || secret.length < 32) {
      throw new Error('Google authentication configuration is incomplete.')
    }

    this.auth = createGoogleAuth(apiUrl, frontUrl, secret, clientId, clientSecret);
  }

  /**
   * Reads the Google identity associated with a valid Better Auth session.
   *
   * @param request - Incoming request containing the authentication cookies.
   * @returns Google account identifier and verified email address.
   * @throws UnauthorizedException When the session or identity is invalid.
   */
  async getIdentity(request: Request): Promise<GoogleIdentity> {
    const headers = fromNodeHeaders(request.headers);
    const session = await this.auth.api.getSession({headers});

    if (!session || !session.user.emailVerified || !session.user.email) {
      throw new UnauthorizedException('invalid Google identity.');
    }

    const accounts = await this.auth.api.listUserAccounts({headers});
    const account = accounts.find((account) => account.providerId === 'google' &&
                                 account.userId === session.user.id,);

    if (!account || !account.accountId) {
      throw new UnauthorizedException('Invalid Google identity.');
    }

    return {
      providerUserId: account.accountId,
      email: session.user.email.trim().toLowerCase(),
    };
  }
}
