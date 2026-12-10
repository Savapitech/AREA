import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { thirdPartyFetch } from '../../common/third-party-fetch';
import type { OAuthProvider } from '../../oauth/interfaces/oauth-provider.inteface';

const GITHUB_API_URL = 'https://api.github.com';
const GITHUB_AUTHORIZATION_URL = 'https://github.com/login/oauth/authorize';
const GITHUB_TOKEN_URL = 'https://github.com/login/oauth/access_token';
const GITHUB_SCOPES = ['repo'];

const logger = new Logger('GithubOAuthProvider');

async function revokeGithubAccessToken(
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
  const encodedClientId = encodeURIComponent(clientId);

  const response = await thirdPartyFetch(
    `${GITHUB_API_URL}/applications/${encodedClientId}/token`,
    {
      method: 'DELETE',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'User-Agent': 'AREA-App',
      },
      body: JSON.stringify({ access_token: token }),
      redirect: 'error',
    },
  );

  if (!response.ok && response.status !== 404) {
    throw new Error(`GitHub token revocation failed (${response.status})`);
  }
}

/**
 * Builds the GitHub OAuth 2.0 provider configuration from environment variables.
 * Returns null when credentials are not configured so startup and CI are not blocked.
 */
export function buildGithubOAuthProvider(
  config: ConfigService,
): OAuthProvider | null {
  const clientId = config.get<string>('GITHUB_CLIENT_ID')?.trim() ?? '';
  const clientSecret = config.get<string>('GITHUB_CLIENT_SECRET')?.trim() ?? '';

  if (!clientId || !clientSecret) {
    logger.warn(
      'GitHub OAuth provider disabled: GITHUB_CLIENT_ID or GITHUB_CLIENT_SECRET is not set',
    );
    return null;
  }

  const explicitRedirectUri =
    config.get<string>('GITHUB_REDIRECT_URI')?.trim() ?? '';
  const apiUrl = (config.get<string>('API_URL')?.trim() ?? '').replace(
    /\/+$/,
    '',
  );

  const redirectUri =
    explicitRedirectUri || (apiUrl ? `${apiUrl}/oauth/github/callback` : '');

  if (!redirectUri) {
    logger.warn(
      'GitHub OAuth provider disabled: neither GITHUB_REDIRECT_URI nor API_URL is set',
    );
    return null;
  }

  return {
    name: 'github',
    authorizationUrl: GITHUB_AUTHORIZATION_URL,
    tokenUrl: GITHUB_TOKEN_URL,
    clientId,
    clientSecret,
    redirectUri,
    scopes: [...GITHUB_SCOPES],
    supportsPkce: true,
    revokeToken: (token, tokenType) =>
      revokeGithubAccessToken(clientId, clientSecret, token, tokenType),
  };
}
