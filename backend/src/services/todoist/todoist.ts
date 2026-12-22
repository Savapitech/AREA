import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { thirdPartyFetch } from '../../common/third-party-fetch';
import type { OAuthProvider } from '../../oauth/interfaces/oauth-provider.inteface';

const TODOIST_AUTHORIZATION_URL = 'https://app.todoist.com/oauth/authorize';
const TODOIST_TOKEN_URL = 'https://api.todoist.com/oauth/access_token';
const TODOIST_REVOKE_URL = 'https://api.todoist.com/api/v1/revoke';
const TODOIST_SCOPES = ['data:read_write'];

const logger = new Logger('TodoistOAuthProvider');

/**
 * Revokes an access token, with the RFC 7009 endpoint of Todoist: HTTP Basic
 * credentials and a JSON body. It only revokes access tokens.
 */
async function revokeTodoistToken(
  clientId: string,
  clientSecret: string,
  token: string,
  tokenType: 'access_token' | 'refresh_token',
): Promise<void> {
  if (tokenType !== 'access_token') {
    return;
  }

  const basicAuth = Buffer.from(`${clientId}:${clientSecret}`).toString(
    'base64',
  );

  const response = await thirdPartyFetch(TODOIST_REVOKE_URL, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basicAuth}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ token, token_type_hint: 'access_token' }),
    redirect: 'error',
  });

  if (!response.ok) {
    throw new Error(`Todoist token revocation failed (${response.status})`);
  }
}

/**
 * Builds the Todoist OAuth 2.0 provider configuration from environment variables.
 * Returns null when credentials are not configured so startup and CI are not blocked.
 *
 * The token request is the standard one. A Todoist application created today
 * gets access tokens that last one hour, with a refresh token that changes at
 * each refresh: the generic OAuth services handle both.
 */
export function buildTodoistOAuthProvider(
  config: ConfigService,
): OAuthProvider | null {
  const clientId = config.get<string>('TODOIST_CLIENT_ID')?.trim() ?? '';
  const clientSecret =
    config.get<string>('TODOIST_CLIENT_SECRET')?.trim() ?? '';

  if (!clientId || !clientSecret) {
    logger.warn(
      'Todoist OAuth provider disabled: TODOIST_CLIENT_ID or TODOIST_CLIENT_SECRET is not set',
    );
    return null;
  }

  const explicitRedirectUri =
    config.get<string>('TODOIST_REDIRECT_URI')?.trim() ?? '';
  const apiUrl = (config.get<string>('API_URL')?.trim() ?? '').replace(
    /\/+$/,
    '',
  );

  const redirectUri =
    explicitRedirectUri || (apiUrl ? `${apiUrl}/oauth/todoist/callback` : '');

  if (!redirectUri) {
    logger.warn(
      'Todoist OAuth provider disabled: neither TODOIST_REDIRECT_URI nor API_URL is set',
    );
    return null;
  }

  return {
    name: 'todoist',
    authorizationUrl: TODOIST_AUTHORIZATION_URL,
    tokenUrl: TODOIST_TOKEN_URL,
    clientId,
    clientSecret,
    redirectUri,
    scopes: [...TODOIST_SCOPES],
    supportsPkce: false,
    revokeToken: (token, tokenType) =>
      revokeTodoistToken(clientId, clientSecret, token, tokenType),
  };
}
