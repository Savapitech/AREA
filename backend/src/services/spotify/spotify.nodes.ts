import { Injectable } from '@nestjs/common';
import {
  checkParams,
  type NodeInput,
  type NodeOutput,
  type NodeType,
  type PollInput,
  type PolledEvent,
} from '../../nodes/node-type';
import { OAuthConnectionService } from '../../oauth/oauth-connection.service';
import { SpotifyClient } from './spotify.client';

const SPOTIFY_ID_PATTERN = /^[A-Za-z0-9]{22}$/;

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/**
 * Extracts a 22-character Spotify ID from a raw ID, a spotify:<type>:<id> URI,
 * or an open.spotify.com/<type>/<id> URL. Returns null if invalid.
 */
export function extractSpotifyId(
  raw: string,
  expectedType: 'track' | 'playlist',
): string | null {
  const value = raw.trim();
  if (!value) {
    return null;
  }

  if (SPOTIFY_ID_PATTERN.test(value)) {
    return value;
  }

  const uriMatch = new RegExp(
    `^spotify:${expectedType}:([A-Za-z0-9]{22})$`,
  ).exec(value);
  if (uriMatch) {
    return uriMatch[1];
  }

  try {
    const parsed = new URL(value);
    if (parsed.hostname !== 'open.spotify.com') {
      return null;
    }
    const segments = parsed.pathname.split('/').filter(Boolean);
    const typeIndex = segments.indexOf(expectedType);
    if (typeIndex !== -1 && segments[typeIndex + 1]) {
      const candidate = segments[typeIndex + 1];
      if (SPOTIFY_ID_PATTERN.test(candidate)) {
        return candidate;
      }
    }
  } catch {
    return null;
  }

  return null;
}

/** Fires when the user likes a new track on Spotify. */
@Injectable()
export class SpotifyTrackLikedAction implements NodeType {
  readonly service = 'spotify';
  readonly operation = 'track_liked';
  readonly kind = 'action';
  readonly description = 'Fires when the user likes a new track on Spotify.';
  readonly params = [] as const;
  readonly outputKeys = [
    'trackId',
    'uri',
    'name',
    'artist',
    'album',
    'url',
    'addedAt',
  ];

  constructor(
    private readonly spotifyClient: SpotifyClient,
    private readonly oauthConnection: OAuthConnectionService,
  ) {}

  validate(config: Record<string, unknown>): string[] {
    return checkParams(this.params, config);
  }

  async execute({ event }: NodeInput): Promise<NodeOutput> {
    return {
      trackId: asString(event?.trackId),
      uri: asString(event?.uri),
      name: asString(event?.name),
      artist: asString(event?.artist),
      album: asString(event?.album),
      url: asString(event?.url),
      addedAt: asString(event?.addedAt),
    };
  }

  async poll({ userId }: PollInput): Promise<PolledEvent[]> {
    const token = await this.oauthConnection.getValidAccessToken(
      userId,
      'spotify',
    );
    const tracks = await this.spotifyClient.getLikedTracks(token);

    return tracks.map((track) => ({
      id: track.addedAt ? `${track.id}:${track.addedAt}` : track.id,
      payload: {
        trackId: track.id,
        uri: track.uri,
        name: track.name,
        artist: track.artist,
        album: track.album,
        url: track.url,
        addedAt: track.addedAt,
      },
    }));
  }
}

/** Adds a track to a Spotify playlist. */
@Injectable()
export class SpotifyAddTrackToPlaylistReaction implements NodeType {
  readonly service = 'spotify';
  readonly operation = 'add_track_to_playlist';
  readonly kind = 'reaction';
  readonly description = 'Adds a track to a Spotify playlist.';
  readonly params = [
    {
      name: 'playlistId',
      type: 'string',
      required: true,
      description: 'Spotify playlist ID, URI, or URL.',
    },
    {
      name: 'trackId',
      type: 'string',
      required: true,
      description: 'Spotify track ID, URI, or URL.',
    },
  ] as const;
  readonly outputKeys = ['playlistId', 'trackId', 'trackUri', 'snapshotId'];

  constructor(
    private readonly spotifyClient: SpotifyClient,
    private readonly oauthConnection: OAuthConnectionService,
  ) {}

  validate(config: Record<string, unknown>): string[] {
    const errors = checkParams(this.params, config);

    if (
      typeof config.playlistId === 'string' &&
      config.playlistId !== '' &&
      !config.playlistId.includes('{{') &&
      !extractSpotifyId(config.playlistId, 'playlist')
    ) {
      errors.push('playlistId must be a valid Spotify playlist ID, URI, or URL');
    }

    if (
      typeof config.trackId === 'string' &&
      config.trackId !== '' &&
      !config.trackId.includes('{{') &&
      !extractSpotifyId(config.trackId, 'track')
    ) {
      errors.push('trackId must be a valid Spotify track ID, URI, or URL');
    }

    return errors;
  }

  async execute({ config, userId }: NodeInput): Promise<NodeOutput> {
    const playlistId = extractSpotifyId(asString(config.playlistId), 'playlist');
    const trackId = extractSpotifyId(asString(config.trackId), 'track');

    if (!playlistId) {
      throw new Error('Invalid Spotify playlist identifier');
    }
    if (!trackId) {
      throw new Error('Invalid Spotify track identifier');
    }

    const trackUri = `spotify:track:${trackId}`;
    const token = await this.oauthConnection.getValidAccessToken(
      userId,
      'spotify',
    );
    const result = await this.spotifyClient.addTrackToPlaylist(
      token,
      playlistId,
      trackUri,
    );

    return {
      playlistId,
      trackId,
      trackUri,
      snapshotId: result.snapshotId,
    };
  }
}

/** Saves (likes) a track in the user's Spotify library. */
@Injectable()
export class SpotifyLikeTrackReaction implements NodeType {
  readonly service = 'spotify';
  readonly operation = 'like_track';
  readonly kind = 'reaction';
  readonly description = "Likes a track in the user's Spotify library.";
  readonly params = [
    {
      name: 'trackId',
      type: 'string',
      required: true,
      description: 'Spotify track ID, URI, or URL.',
    },
  ] as const;
  readonly outputKeys = ['trackId', 'trackUri'];

  constructor(
    private readonly spotifyClient: SpotifyClient,
    private readonly oauthConnection: OAuthConnectionService,
  ) {}

  validate(config: Record<string, unknown>): string[] {
    const errors = checkParams(this.params, config);

    if (
      typeof config.trackId === 'string' &&
      config.trackId !== '' &&
      !config.trackId.includes('{{') &&
      !extractSpotifyId(config.trackId, 'track')
    ) {
      errors.push('trackId must be a valid Spotify track ID, URI, or URL');
    }

    return errors;
  }

  async execute({ config, userId }: NodeInput): Promise<NodeOutput> {
    const trackId = extractSpotifyId(asString(config.trackId), 'track');

    if (!trackId) {
      throw new Error('Invalid Spotify track identifier');
    }

    const token = await this.oauthConnection.getValidAccessToken(
      userId,
      'spotify',
    );
    await this.spotifyClient.likeTrack(token, trackId);

    return {
      trackId,
      trackUri: `spotify:track:${trackId}`,
    };
  }
}
