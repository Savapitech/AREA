import { thirdPartyFetch } from '../../common/third-party-fetch';
import { SpotifyClient } from './spotify.client';

jest.mock('../../common/third-party-fetch', () => ({
  thirdPartyFetch: jest.fn(),
}));

const mockedFetch = thirdPartyFetch as jest.MockedFunction<
  typeof thirdPartyFetch
>;

describe('SpotifyClient', () => {
  let client: SpotifyClient;

  beforeEach(() => {
    jest.clearAllMocks();
    client = new SpotifyClient();
  });

  describe('getLikedTracks', () => {
    it('fetches and maps liked tracks while skipping null tracks', async () => {
      mockedFetch.mockResolvedValue(
        new Response(
          JSON.stringify({
            items: [
              {
                added_at: '2026-12-15T12:00:00Z',
                track: {
                  id: '4cOdK2wGLETKBW3PvgPWqT',
                  uri: 'spotify:track:4cOdK2wGLETKBW3PvgPWqT',
                  name: 'Never Gonna Give You Up',
                  artists: [{ name: 'Rick Astley' }, { name: 'Feat Artist' }],
                  album: { name: 'Whenever You Need Somebody' },
                  external_urls: {
                    spotify:
                      'https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT',
                  },
                },
              },
              {
                added_at: '2026-12-14T10:00:00Z',
                track: null,
              },
            ],
          }),
          { status: 200 },
        ),
      );

      const tracks = await client.getLikedTracks('access-token');

      expect(mockedFetch).toHaveBeenCalledWith(
        'https://api.spotify.com/v1/me/tracks?limit=20',
        expect.objectContaining({
          headers: expect.any(Headers),
        }),
      );
      const sentHeaders = mockedFetch.mock.calls[0][1]?.headers as Headers;
      expect(sentHeaders.get('Authorization')).toBe('Bearer access-token');

      expect(tracks).toEqual([
        {
          id: '4cOdK2wGLETKBW3PvgPWqT',
          uri: 'spotify:track:4cOdK2wGLETKBW3PvgPWqT',
          name: 'Never Gonna Give You Up',
          artist: 'Rick Astley, Feat Artist',
          album: 'Whenever You Need Somebody',
          url: 'https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT',
          addedAt: '2026-12-15T12:00:00Z',
        },
      ]);
    });

    it('throws on non-OK API response', async () => {
      mockedFetch.mockResolvedValue(
        new Response('Invalid access token', { status: 401 }),
      );

      await expect(client.getLikedTracks('bad-token')).rejects.toThrow(
        'Spotify API error 401: Invalid access token',
      );
    });
  });

  describe('addTrackToPlaylist', () => {
    it('posts track URI to the playlist and returns snapshotId', async () => {
      mockedFetch.mockResolvedValue(
        new Response(JSON.stringify({ snapshot_id: 'snap-123' }), {
          status: 201,
        }),
      );

      const result = await client.addTrackToPlaylist(
        'access-token',
        '37i9dQZF1DXcBWIGoYBM5M',
        'spotify:track:4cOdK2wGLETKBW3PvgPWqT',
      );

      expect(mockedFetch).toHaveBeenCalledWith(
        'https://api.spotify.com/v1/playlists/37i9dQZF1DXcBWIGoYBM5M/tracks',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            uris: ['spotify:track:4cOdK2wGLETKBW3PvgPWqT'],
          }),
        }),
      );
      expect(result).toEqual({ snapshotId: 'snap-123' });
    });
  });

  describe('likeTrack', () => {
    it('sends PUT /me/tracks and handles empty 200 response', async () => {
      mockedFetch.mockResolvedValue(new Response(null, { status: 200 }));

      await expect(
        client.likeTrack('access-token', '4cOdK2wGLETKBW3PvgPWqT'),
      ).resolves.toBeUndefined();

      expect(mockedFetch).toHaveBeenCalledWith(
        'https://api.spotify.com/v1/me/tracks',
        expect.objectContaining({
          method: 'PUT',
          body: JSON.stringify({ ids: ['4cOdK2wGLETKBW3PvgPWqT'] }),
        }),
      );
    });
  });
});
