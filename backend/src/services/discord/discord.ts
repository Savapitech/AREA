import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { thirdPartyFetch } from '../../common/third-party-fetch';
import type { OAuthProvider } from '../../oauth/interfaces/oauth-provider.inteface';

const DISCORD_AUTHORIZATION_URL = 'https://discord.com/oauth2/authorize';
const DISCORD_TOKEN_URL = 'https://discord.com/api/oauth2/token';
const DISCORD_REVOKE_URL = 'https://discord.com/api/oauth2/token/revoke';
const DISCORD_SCOPES = ['identify', 'bot'];

const logger = new Logger('DiscordOAuthProvider');

async function revokeDiscordToken(
  clientId: string,
  clientSecret: string,
  token: string,
  tokenType: 'access_token' | 'refresh_token',
): Promise<void> {
  const basicAuth = Buffer.from(`${clientId}:${clientSecret}`).toString(
    'base64',
  );
  const body = new URLSearchParams({
    token,
    token_type_hint: tokenType,
  });

  const response = await thirdPartyFetch(DISCORD_REVOKE_URL, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basicAuth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
      'User-Agent': 'AREA-App',
    },
    body: body.toString(),
    redirect: 'error',
  });

  if (!response.ok) {
    throw new Error(`Discord token revocation failed (${response.status})`);
  }
}

/**
 * Builds the Discord OAuth 2.0 provider configuration from environment variables.
 * Returns null when credentials are not configured so startup and CI are not blocked.
 */
export function buildDiscordOAuthProvider(
  config: ConfigService,
): OAuthProvider | null {
  const clientId = config.get<string>('DISCORD_CLIENT_ID')?.trim() ?? '';
  const clientSecret =
    config.get<string>('DISCORD_CLIENT_SECRET')?.trim() ?? '';

  if (!clientId || !clientSecret) {
    logger.warn(
      'Discord OAuth provider disabled: DISCORD_CLIENT_ID or DISCORD_CLIENT_SECRET is not set',
    );
    return null;
  }

  const explicitRedirectUri =
    config.get<string>('DISCORD_REDIRECT_URI')?.trim() ?? '';
  const apiUrl = (config.get<string>('API_URL')?.trim() ?? '').replace(
    /\/+$/,
    '',
  );

  const redirectUri =
    explicitRedirectUri || (apiUrl ? `${apiUrl}/oauth/discord/callback` : '');

  if (!redirectUri) {
    logger.warn(
      'Discord OAuth provider disabled: neither DISCORD_REDIRECT_URI nor API_URL is set',
    );
    return null;
  }

  return {
    name: 'discord',
    authorizationUrl: DISCORD_AUTHORIZATION_URL,
    tokenUrl: DISCORD_TOKEN_URL,
    clientId,
    clientSecret,
    redirectUri,
    scopes: [...DISCORD_SCOPES],
    supportsPkce: false,
    revokeToken: (token, tokenType) =>
      revokeDiscordToken(clientId, clientSecret, token, tokenType),
  };
}
