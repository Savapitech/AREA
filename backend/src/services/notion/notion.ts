import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { OAuthProvider } from '../../oauth/interfaces/oauth-provider.inteface';

const NOTION_AUTHORIZATION_URL = 'https://api.notion.com/v1/oauth/authorize';
const NOTION_TOKEN_URL = 'https://api.notion.com/v1/oauth/token';

const logger = new Logger('NotionOAuthProvider');

/**
 * Builds the Notion OAuth 2.0 provider configuration from environment variables.
 * Returns null when credentials are not configured so startup and CI are not blocked.
 *
 * Notion has no scopes (the rights are set on the connection in Notion), asks
 * for owner=user in the authorization URL, and wants the client credentials in
 * an HTTP Basic header with a JSON body at the token endpoint.
 */
export function buildNotionOAuthProvider(
  config: ConfigService,
): OAuthProvider | null {
  const clientId = config.get<string>('NOTION_CLIENT_ID')?.trim() ?? '';
  const clientSecret = config.get<string>('NOTION_CLIENT_SECRET')?.trim() ?? '';

  if (!clientId || !clientSecret) {
    logger.warn(
      'Notion OAuth provider disabled: NOTION_CLIENT_ID or NOTION_CLIENT_SECRET is not set',
    );
    return null;
  }

  const explicitRedirectUri =
    config.get<string>('NOTION_REDIRECT_URI')?.trim() ?? '';
  const apiUrl = (config.get<string>('API_URL')?.trim() ?? '').replace(
    /\/+$/,
    '',
  );

  const redirectUri =
    explicitRedirectUri || (apiUrl ? `${apiUrl}/oauth/notion/callback` : '');

  if (!redirectUri) {
    logger.warn(
      'Notion OAuth provider disabled: neither NOTION_REDIRECT_URI nor API_URL is set',
    );
    return null;
  }

  return {
    name: 'notion',
    authorizationUrl: NOTION_AUTHORIZATION_URL,
    tokenUrl: NOTION_TOKEN_URL,
    clientId,
    clientSecret,
    redirectUri,
    scopes: [],
    supportsPkce: false,
    authorizationParams: { owner: 'user' },
    tokenAuthMethod: 'client_secret_basic',
    tokenRequestFormat: 'json',
  };
}
