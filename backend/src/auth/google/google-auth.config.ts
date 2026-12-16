import { betterAuth } from 'better-auth';
import type { Pool } from 'pg';

/**
 * Creates the Better Auth instance dedicated to Google authentication.
 *
 * @param apiUrl - Public URL of the AREA backend.
 * @param frontendUrl - Public URL of the AREA frontend.
 * @param secret - Secret used to protect authentication cookies.
 * @param clientId - Google OAuth client identifier.
 * @param clientSecret - Google OAuth client secret.
 * @returns The configured Better Auth instance.
 */
export function createGoogleAuth(
  apiUrl: string,
  frontendUrl: string,
  secret: string,
  clientId: string,
  clientSecret: string,
  database: Pool,
) {
  return betterAuth({
    database,
    baseURL: apiUrl,
    basePath: '/auth/oidc',
    secret,
    trustedOrigins: [frontendUrl, apiUrl],

    user: {
      modelName: 'ba_users',
    },

    verification: {
      modelName: 'ba_verifications',
    },

    emailAndPassword: {
      enabled: false,
    },
    socialProviders: {
      google: {
        clientId,
        clientSecret,
      },
    },

    session: {
      modelName: 'ba_sessions',
      expiresIn: 300,
      cookieCache: {
        enabled: true,
        maxAge: 300,
        strategy: 'jwe',
      },
    },

    account: {
      modelName: 'ba_accounts',
      storeAccountCookie: false,
      storeStateStrategy: 'database',
      skipStateCookieCheck: true,
      accountLinking: {
        enabled: false,
      },
    },

    advanced: {
      cookiePrefix: 'area-google',
    },
  });
}
