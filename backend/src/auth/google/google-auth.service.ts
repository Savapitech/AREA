import {
  Injectable,
  UnauthorizedException,
  ServiceUnavailableException,
  Logger,
  type OnModuleDestroy,
} from '@nestjs/common';
import { createGoogleAuth } from './google-auth.config';
import { ConfigService } from '@nestjs/config';
import { fromNodeHeaders } from 'better-auth/node';
import type { Request } from 'express';
import { Pool } from 'pg';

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
export class GoogleAuthService implements OnModuleDestroy {
  private auth: ReturnType<typeof createGoogleAuth> | null = null;
  private readonly logger = new Logger(GoogleAuthService.name);
  private pool: Pool | null = null;

  constructor(private readonly config: ConfigService) {}

  async onModuleDestroy(): Promise<void> {
    await this.pool?.end();
  }

  /**
   * Returns the Google authentication instance, creating it on first use.
   *
   * @returns The shared Better Auth instance.
   * @throws ServiceUnavailableException When Google authentication is unavailable.
   */
  getAuth(): ReturnType<typeof createGoogleAuth> {
    if (this.auth) {
      return this.auth;
    }

    const apiUrl = this.config.get<string>('API_URL')?.trim();
    const frontUrl = this.config.get<string>('FRONTEND_URL')?.trim();
    const secret = this.config.get<string>('BETTER_AUTH_SECRET')?.trim();
    const clientId = this.config.get<string>('GOOGLE_CLIENT_ID')?.trim();
    const clientSecret = this.config
      .get<string>('GOOGLE_CLIENT_SECRET')
      ?.trim();

    if (
      !apiUrl ||
      !frontUrl ||
      !clientId ||
      !clientSecret ||
      !secret ||
      secret.length < 32
    ) {
      throw new ServiceUnavailableException(
        'Google authentication is not configured.',
      );
    }

    this.pool = new Pool({
      host: this.config.getOrThrow<string>('DB_HOST'),
      port: Number(this.config.getOrThrow<string>('DB_PORT')),
      user: this.config.getOrThrow<string>('DB_USER'),
      password: this.config.getOrThrow<string>('DB_PASSWORD'),
      database: this.config.getOrThrow<string>('DB_NAME'),
      connectionTimeoutMillis: 10_000,
    });

    this.pool.on('error', () => {
      this.logger.error('Google auth database connection failed');
    });

    this.auth = createGoogleAuth(
      apiUrl,
      frontUrl,
      secret,
      clientId,
      clientSecret,
      this.pool,
    );
    return this.auth;
  }

  /**
   * Reads the Google identity associated with a valid Better Auth session.
   *
   * @param request - Incoming request containing the authentication cookies.
   * @returns Google account identifier and verified email address.
   * @throws UnauthorizedException When the session or identity is invalid.
   */
  async getIdentity(request: Request): Promise<GoogleIdentity> {
    const auth = this.getAuth();
    const headers = fromNodeHeaders(request.headers);
    const session = await auth.api.getSession({ headers });

    if (!session || !session.user.emailVerified || !session.user.email) {
      throw new UnauthorizedException('Invalid Google identity.');
    }

    const accounts = await auth.api.listUserAccounts({ headers });
    const account = accounts.find(
      (account) =>
        account.providerId === 'google' && account.userId === session.user.id,
    );

    if (!account || !account.accountId) {
      throw new UnauthorizedException('Invalid Google identity.');
    }

    return {
      providerUserId: account.accountId,
      email: session.user.email.trim().toLowerCase(),
    };
  }
}
