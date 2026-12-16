import type { OAuthConnectionService } from '../../oauth/oauth-connection.service';
import type { SpotifyClient } from './spotify.client';
import {
  extractSpotifyId,
  SpotifyAddTrackToPlaylistReaction,
  SpotifyLikeTrackReaction,
  SpotifyTrackLikedAction,
} from './spotify.nodes';

const TRACK_ID = '4cOdK2wGLETKBW3PvgPWqT';
const PLAYLIST_ID = '37i9dQZF1DXcBWIGoYBM5M';

function makeDeps() {
  const getLikedTracks = jest.fn();
  const addTrackToPlaylist = jest.fn();
  const likeTrack = jest.fn();
  const getValidAccessToken = jest.fn().mockResolvedValue('spotify-token');

  const spotifyClient = {
    getLikedTracks,
    addTrackToPlaylist,
    likeTrack,
  } as unknown as jest.Mocked<SpotifyClient>;

  const oauthConnection = {
    getValidAccessToken,
  } as unknown as jest.Mocked<OAuthConnectionService>;

  return {
    spotifyClient,
    oauthConnection,
    getLikedTracks,
    addTrackToPlaylist,
    likeTrack,
    getValidAccessToken,
  };
}

describe('extractSpotifyId', () => {
  it('accepts raw 22-char IDs, URIs, and open.spotify.com URLs', () => {
    expect(extractSpotifyId(TRACK_ID, 'track')).toBe(TRACK_ID);
    expect(extractSpotifyId(`spotify:track:${TRACK_ID}`, 'track')).toBe(
      TRACK_ID,
    );
    expect(
      extractSpotifyId(
        `https://open.spotify.com/track/${TRACK_ID}?si=abc123`,
        'track',
      ),
    ).toBe(TRACK_ID);
    expect(
      extractSpotifyId(
        `https://open.spotify.com/intl-fr/playlist/${PLAYLIST_ID}`,
        'playlist',
      ),
    ).toBe(PLAYLIST_ID);
  });

  it('rejects mismatched types and malformed values', () => {
    expect(extractSpotifyId(`spotify:playlist:${PLAYLIST_ID}`, 'track')).toBeNull();
    expect(extractSpotifyId('not-a-valid-id', 'track')).toBeNull();
    expect(
      extractSpotifyId(`https://evil.example/track/${TRACK_ID}`, 'track'),
    ).toBeNull();
  });
});

describe('SpotifyTrackLikedAction', () => {
  it('validates empty config', () => {
    const { spotifyClient, oauthConnection } = makeDeps();
    const action = new SpotifyTrackLikedAction(spotifyClient, oauthConnection);

    expect(action.validate({})).toEqual([]);
  });

  it('executes by projecting event fields', async () => {
    const { spotifyClient, oauthConnection } = makeDeps();
    const action = new SpotifyTrackLikedAction(spotifyClient, oauthConnection);

    const output = await action.execute({
      config: {},
      userId: 'user-1',
      event: {
        trackId: TRACK_ID,
        uri: `spotify:track:${TRACK_ID}`,
        name: 'Song',
        artist: 'Artist',
        album: 'Album',
        url: `https://open.spotify.com/track/${TRACK_ID}`,
        addedAt: '2026-12-15T12:00:00Z',
      },
    });

    expect(output).toEqual({
      trackId: TRACK_ID,
      uri: `spotify:track:${TRACK_ID}`,
      name: 'Song',
      artist: 'Artist',
      album: 'Album',
      url: `https://open.spotify.com/track/${TRACK_ID}`,
      addedAt: '2026-12-15T12:00:00Z',
    });
  });

  it('polls liked tracks using the user OAuth token', async () => {
    const {
      spotifyClient,
      oauthConnection,
      getLikedTracks,
      getValidAccessToken,
    } = makeDeps();
    getLikedTracks.mockResolvedValue([
      {
        id: TRACK_ID,
        uri: `spotify:track:${TRACK_ID}`,
        name: 'Song',
        artist: 'Artist',
        album: 'Album',
        url: `https://open.spotify.com/track/${TRACK_ID}`,
        addedAt: '2026-12-15T12:00:00Z',
      },
    ]);

    const action = new SpotifyTrackLikedAction(spotifyClient, oauthConnection);
    const events = await action.poll({ config: {}, userId: 'user-1' });

    expect(getValidAccessToken).toHaveBeenCalledWith('user-1', 'spotify');
    expect(getLikedTracks).toHaveBeenCalledWith('spotify-token');
    expect(events).toEqual([
      {
        id: `${TRACK_ID}:2026-12-15T12:00:00Z`,
        payload: {
          trackId: TRACK_ID,
          uri: `spotify:track:${TRACK_ID}`,
          name: 'Song',
          artist: 'Artist',
          album: 'Album',
          url: `https://open.spotify.com/track/${TRACK_ID}`,
          addedAt: '2026-12-15T12:00:00Z',
        },
      },
    ]);
  });
});

describe('SpotifyAddTrackToPlaylistReaction', () => {
  it('validates IDs, URIs, URLs and key paths', () => {
    const { spotifyClient, oauthConnection } = makeDeps();
    const reaction = new SpotifyAddTrackToPlaylistReaction(
      spotifyClient,
      oauthConnection,
    );

    expect(
      reaction.validate({
        playlistId: PLAYLIST_ID,
        trackId: `spotify:track:${TRACK_ID}`,
      }),
    ).toEqual([]);

    expect(
      reaction.validate({
        playlistId: '{{trigger.playlistId}}',
        trackId: '{{trigger.uri}}',
      }),
    ).toEqual([]);

    expect(
      reaction.validate({
        playlistId: 'bad',
        trackId: 'bad',
      }),
    ).toEqual([
      'playlistId must be a valid Spotify playlist ID, URI, or URL',
      'trackId must be a valid Spotify track ID, URI, or URL',
    ]);
  });

  it('adds the normalized track URI to the playlist', async () => {
    const {
      spotifyClient,
      oauthConnection,
      addTrackToPlaylist,
      getValidAccessToken,
    } = makeDeps();
    addTrackToPlaylist.mockResolvedValue({
      snapshotId: 'snap-42',
    });

    const reaction = new SpotifyAddTrackToPlaylistReaction(
      spotifyClient,
      oauthConnection,
    );

    const output = await reaction.execute({
      userId: 'user-1',
      config: {
        playlistId: `https://open.spotify.com/playlist/${PLAYLIST_ID}?si=123`,
        trackId: TRACK_ID,
      },
    });

    expect(getValidAccessToken).toHaveBeenCalledWith('user-1', 'spotify');
    expect(addTrackToPlaylist).toHaveBeenCalledWith(
      'spotify-token',
      PLAYLIST_ID,
      `spotify:track:${TRACK_ID}`,
    );
    expect(output).toEqual({
      playlistId: PLAYLIST_ID,
      trackId: TRACK_ID,
      trackUri: `spotify:track:${TRACK_ID}`,
      snapshotId: 'snap-42',
    });
  });

  it('throws when playlistId or trackId is invalid at runtime', async () => {
    const { spotifyClient, oauthConnection } = makeDeps();
    const reaction = new SpotifyAddTrackToPlaylistReaction(
      spotifyClient,
      oauthConnection,
    );

    await expect(
      reaction.execute({
        userId: 'user-1',
        config: { playlistId: 'invalid', trackId: TRACK_ID },
      }),
    ).rejects.toThrow('Invalid Spotify playlist identifier');

    await expect(
      reaction.execute({
        userId: 'user-1',
        config: { playlistId: PLAYLIST_ID, trackId: 'invalid' },
      }),
    ).rejects.toThrow('Invalid Spotify track identifier');
  });
});

describe('SpotifyLikeTrackReaction', () => {
  it('validates trackId and key paths', () => {
    const { spotifyClient, oauthConnection } = makeDeps();
    const reaction = new SpotifyLikeTrackReaction(
      spotifyClient,
      oauthConnection,
    );

    expect(reaction.validate({ trackId: TRACK_ID })).toEqual([]);
    expect(reaction.validate({ trackId: '{{trigger.trackId}}' })).toEqual([]);
    expect(reaction.validate({ trackId: 'bad-id' })).toEqual([
      'trackId must be a valid Spotify track ID, URI, or URL',
    ]);
  });

  it('likes the normalized track ID', async () => {
    const { spotifyClient, oauthConnection, likeTrack, getValidAccessToken } =
      makeDeps();
    likeTrack.mockResolvedValue(undefined);

    const reaction = new SpotifyLikeTrackReaction(
      spotifyClient,
      oauthConnection,
    );

    const output = await reaction.execute({
      userId: 'user-1',
      config: { trackId: `spotify:track:${TRACK_ID}` },
    });

    expect(getValidAccessToken).toHaveBeenCalledWith('user-1', 'spotify');
    expect(likeTrack).toHaveBeenCalledWith('spotify-token', TRACK_ID);
    expect(output).toEqual({
      trackId: TRACK_ID,
      trackUri: `spotify:track:${TRACK_ID}`,
    });
  });

  it('throws when trackId is invalid at runtime', async () => {
    const { spotifyClient, oauthConnection } = makeDeps();
    const reaction = new SpotifyLikeTrackReaction(
      spotifyClient,
      oauthConnection,
    );

    await expect(
      reaction.execute({
        userId: 'user-1',
        config: { trackId: 'invalid' },
      }),
    ).rejects.toThrow('Invalid Spotify track identifier');
  });
});
