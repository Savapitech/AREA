import { betterAuth } from 'better-auth';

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
export function createGoogleAuth(apiUrl: string, frontendUrl: string,
              secret: string, clientId: string, clientSecret: string) {
  return betterAuth({
    baseURL: apiUrl,
    basePath: '/auth/oidc',
    secret,
    trustedOrigins: [frontendUrl],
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
      expiresIn: 300,
      cookieCache: {
        enabled: true,
        maxAge: 300,
        strategy: 'jwe',
      },
    },

    account: {
      storeAccountCookie: false,
      storeStateStrategy: 'cookie',
      accountLinking: {
        enabled: false,
      },
    },

    advanced: {
      cookiePrefix: 'area-google',
    },
  });
}
