import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { OAuthProvider } from '../../oauth/interfaces/oauth-provider.inteface';

const GITHUB_AUTHORIZATION_URL = 'https://github.com/login/oauth/authorize';
const GITHUB_TOKEN_URL = 'https://github.com/login/oauth/access_token';
const GITHUB_SCOPES = ['repo'];

const logger = new Logger('GithubOAuthProvider');

function isSecureOAuthUrl(rawUrl: string): boolean {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return false;
  }

  if (url.protocol === 'https:') {
    return true;
  }

  if (
    url.protocol === 'http:' &&
    (url.hostname === 'localhost' || url.hostname === '127.0.0.1')
  ) {
    return true;
  }

  return false;
}

/**
 * Builds the GitHub OAuth 2.0 provider configuration from environment variables.
 * Returns null when credentials are not configured or when the redirect URI is
 * insecure outside production so local LAN mobile testing and CI are not blocked.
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

  if (!isSecureOAuthUrl(redirectUri)) {
    const nodeEnv = config.get<string>('NODE_ENV')?.trim() ?? '';
    if (nodeEnv === 'production') {
      throw new Error(
        `github: insecure OAuth redirect URI (${redirectUri}). Use HTTPS in production`,
      );
    }

    logger.warn(
      `GitHub OAuth provider disabled: insecure redirect URI (${redirectUri}). Use HTTPS or localhost`,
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
    supportsPkce: false,
  };
}
