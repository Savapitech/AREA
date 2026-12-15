import { ConfigService } from '@nestjs/config';
import { buildSpotifyOAuthProvider } from './spotify-oauth.provider';

function makeConfig(values: Record<string, string | undefined>): ConfigService {
  return {
    get: jest.fn((key: string) => values[key]),
  } as unknown as ConfigService;
}

describe('buildSpotifyOAuthProvider', () => {
  it('returns null when credentials are missing', () => {
    const config = makeConfig({
      SPOTIFY_CLIENT_ID: 'client-id',
      API_URL: 'http://127.0.0.1:3000',
    });

    expect(buildSpotifyOAuthProvider(config)).toBeNull();
  });

  it('returns null when neither SPOTIFY_REDIRECT_URI nor API_URL is set', () => {
    const config = makeConfig({
      SPOTIFY_CLIENT_ID: 'client-id',
      SPOTIFY_CLIENT_SECRET: 'client-secret',
    });

    expect(buildSpotifyOAuthProvider(config)).toBeNull();
  });

  it('derives the redirectUri from API_URL when SPOTIFY_REDIRECT_URI is absent', () => {
    const config = makeConfig({
      SPOTIFY_CLIENT_ID: 'client-id',
      SPOTIFY_CLIENT_SECRET: 'client-secret',
      API_URL: 'http://127.0.0.1:3000///',
    });

    const provider = buildSpotifyOAuthProvider(config);

    expect(provider).toEqual({
      name: 'spotify',
      authorizationUrl: 'https://accounts.spotify.com/authorize',
      tokenUrl: 'https://accounts.spotify.com/api/token',
      clientId: 'client-id',
      clientSecret: 'client-secret',
      redirectUri: 'http://127.0.0.1:3000/oauth/spotify/callback',
      scopes: [
        'user-library-read',
        'user-library-modify',
        'playlist-modify-public',
        'playlist-modify-private',
      ],
      supportsPkce: true,
    });
  });

  it('prefers SPOTIFY_REDIRECT_URI over API_URL when both are set', () => {
    const config = makeConfig({
      SPOTIFY_CLIENT_ID: 'client-id',
      SPOTIFY_CLIENT_SECRET: 'client-secret',
      API_URL: 'http://localhost:3000',
      SPOTIFY_REDIRECT_URI: 'http://127.0.0.1:3000/oauth/spotify/callback',
    });

    const provider = buildSpotifyOAuthProvider(config);

    expect(provider?.redirectUri).toBe(
      'http://127.0.0.1:3000/oauth/spotify/callback',
    );
  });
});
