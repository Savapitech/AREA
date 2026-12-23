import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { thirdPartyFetch } from '../../common/third-party-fetch';
import type { OAuthProvider } from '../../oauth/interfaces/oauth-provider.inteface';

const GMAIL_AUTHORIZATION_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GMAIL_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GMAIL_REVOCATION_URL = 'https://oauth2.googleapis.com/revoke';
const GMAIL_SCOPES = ['https://www.googleapis.com/auth/gmail.modify'];
export const GOOGLE_CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.events';

const logger = new Logger('GmailOauthProvider');

/**
 * Revokes a delegated Google OAuth token.
 *
 * @param token - Access or refresh token to revoke.
 */
async function revokeGmailToken(token: string) {
  const response = await thirdPartyFetch(GMAIL_REVOCATION_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({token}).toString(),
    redirect: 'error',
  });

  if (!response.ok) {
    throw new Error(`Gmail token revocation failed (${response.status})`);
  }
}

/**
 * Builds the Gmail OAuth 2.0 provider configuration from environment variables.
 * Returns null when credentials are not configured so startup and CI are not blocked.
 *
 * @param config - Application configuration.
 * @returns The Gmail OAuth provider, or null when unavailable.
 */
export function buildGmailOAuthProvider(config: ConfigService,): OAuthProvider | null {
  const clientId = config.get<string>('GMAIL_CLIENT_ID')?.trim() ?? '';
  const clientSecret = config.get<string>('GMAIL_CLIENT_SECRET')?.trim() ?? '';

  if (!clientId || !clientSecret) {
    logger.warn('Gmail OAuth provider disabled: GMAIL_CLIENT_ID or GMAIL_CLIENT_SECRET is not set',);
    return null;
  }

  const explicitRedirectUri =  config.get<string>('GMAIL_REDIRECT_URI')?.trim() ?? '';
  const apiUrl = (config.get<string>('API_URL')?.trim() ?? '').replace(/\/+$/,'',);

  const redirectUri = explicitRedirectUri || (apiUrl ? `${apiUrl}/oauth/gmail/callback` : '');

  if (!redirectUri) {
    logger.warn('Gmail OAuth provider disabled: neither GMAIL_REDIRECT_URI nor API_URL is set',);
    return null;
  }

  const authorizationUrl = new URL(GMAIL_AUTHORIZATION_URL);
  authorizationUrl.searchParams.set('access_type', 'offline');
  authorizationUrl.searchParams.set('prompt', 'consent');

  const calendarEnabled = Boolean(config.get<string>('GOOGLE_CLIENT_ID')?.trim());

  return {
    name: 'gmail',
    authorizationUrl: authorizationUrl.toString(),
    tokenUrl: GMAIL_TOKEN_URL,
    clientId,
    clientSecret,
    redirectUri,
    scopes: calendarEnabled ? [...GMAIL_SCOPES, GOOGLE_CALENDAR_SCOPE] : [...GMAIL_SCOPES],
    requireGrantedScopes: calendarEnabled,
    supportsPkce: true,
    revokeToken: (token) => revokeGmailToken(token),
  };
}
