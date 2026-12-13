import { ConfigService } from '@nestjs/config';

export const MIN_JWT_SECRET_LENGTH = 32;

/**
 * Reads the key signing the access tokens and refuses a missing or short
 * one, so a server started without `make setup` stops at once instead of
 * failing at the first login.
 */
export function readJwtSecret(config: ConfigService): string {
  const secret = config.get<string>('JWT_SECRET')?.trim() ?? '';

  if (secret.length < MIN_JWT_SECRET_LENGTH) {
    throw new Error(
      `JWT_SECRET must contain at least ${MIN_JWT_SECRET_LENGTH} characters, run make setup`,
    );
  }
  return secret;
}
