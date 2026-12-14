import { Injectable } from "@nestjs/common";
import { createGoogleAuth } from "./google-auth.config";
import { ConfigService } from "@nestjs/config";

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
}
