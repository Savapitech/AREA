import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { OAuthProvider } from '../../oauth/interfaces/oauth-provider.inteface';

const SPOTIFY_AUTHORIZATION_URL = 'https://accounts.spotify.com/authorize';
const SPOTIFY_TOKEN_URL = 'https://accounts.spotify.com/api/token';
const SPOTIFY_SCOPES = [
  'user-library-read',
  'user-library-modify',
  'playlist-modify-public',
  'playlist-modify-private',
];

const logger = new Logger('SpotifyOAuthProvider');

/**
 * Builds the Spotify OAuth 2.0 provider configuration from environment variables.
 * Returns null when credentials are not configured so startup and CI are not blocked.
 */
export function buildSpotifyOAuthProvider(
  config: ConfigService,
): OAuthProvider | null {
  const clientId = config.get<string>('SPOTIFY_CLIENT_ID')?.trim() ?? '';
  const clientSecret =
    config.get<string>('SPOTIFY_CLIENT_SECRET')?.trim() ?? '';

  if (!clientId || !clientSecret) {
    logger.warn(
      'Spotify OAuth provider disabled: SPOTIFY_CLIENT_ID or SPOTIFY_CLIENT_SECRET is not set',
    );
    return null;
  }

  const explicitRedirectUri =
    config.get<string>('SPOTIFY_REDIRECT_URI')?.trim() ?? '';
  const apiUrl = (config.get<string>('API_URL')?.trim() ?? '').replace(
    /\/+$/,
    '',
  );

  const redirectUri =
    explicitRedirectUri || (apiUrl ? `${apiUrl}/oauth/spotify/callback` : '');

  if (!redirectUri) {
    logger.warn(
      'Spotify OAuth provider disabled: neither SPOTIFY_REDIRECT_URI nor API_URL is set',
    );
    return null;
  }

  return {
    name: 'spotify',
    authorizationUrl: SPOTIFY_AUTHORIZATION_URL,
    tokenUrl: SPOTIFY_TOKEN_URL,
    clientId,
    clientSecret,
    redirectUri,
    scopes: [...SPOTIFY_SCOPES],
    supportsPkce: true,
  };
}
