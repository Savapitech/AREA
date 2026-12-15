import { Injectable } from '@nestjs/common';
import { thirdPartyFetch } from '../../common/third-party-fetch';

const SPOTIFY_API = 'https://api.spotify.com/v1';

export interface SpotifyLikedTrackItem {
  id: string;
  uri: string;
  name: string;
  artist: string;
  album: string;
  url: string;
  addedAt: string;
}

export interface SpotifyAddToPlaylistResult {
  snapshotId: string;
}

interface RawSavedTracksResponse {
  items?: Array<{
    added_at?: unknown;
    track?: {
      id?: unknown;
      uri?: unknown;
      name?: unknown;
      artists?: Array<{ name?: unknown }>;
      album?: { name?: unknown };
      external_urls?: { spotify?: unknown };
    } | null;
  }>;
}

interface RawPlaylistSnapshotResponse {
  snapshot_id?: unknown;
}

/** HTTP client for the Spotify Web API. */
@Injectable()
export class SpotifyClient {
  private async request<T>(
    token: string,
    path: string,
    init?: RequestInit,
  ): Promise<T> {
    const headers = new Headers(init?.headers);
    headers.set('Authorization', `Bearer ${token}`);
    if (!headers.has('Accept')) {
      headers.set('Accept', 'application/json');
    }
    if (!headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    const res = await thirdPartyFetch(`${SPOTIFY_API}${path}`, {
      ...init,
      headers,
    });

    if (!res.ok) {
      throw new Error(`Spotify API error ${res.status}: ${await res.text()}`);
    }

    const text = await res.text();
    if (!text) {
      return undefined as T;
    }

    return JSON.parse(text) as T;
  }

  async getLikedTracks(
    token: string,
    limit = 20,
  ): Promise<SpotifyLikedTrackItem[]> {
    const data = await this.request<RawSavedTracksResponse>(
      token,
      `/me/tracks?limit=${limit}`,
    );

    const items = Array.isArray(data?.items) ? data.items : [];

    return items
      .filter((item) => item.track && typeof item.track.id === 'string')
      .map((item) => {
        const track = item.track!;
        const id = String(track.id);
        const artists = Array.isArray(track.artists)
          ? track.artists
              .map((a) => (typeof a?.name === 'string' ? a.name : ''))
              .filter(Boolean)
              .join(', ')
          : '';

        return {
          id,
          uri: typeof track.uri === 'string' ? track.uri : `spotify:track:${id}`,
          name: typeof track.name === 'string' ? track.name : '',
          artist: artists,
          album: typeof track.album?.name === 'string' ? track.album.name : '',
          url:
            typeof track.external_urls?.spotify === 'string'
              ? track.external_urls.spotify
              : '',
          addedAt: typeof item.added_at === 'string' ? item.added_at : '',
        };
      });
  }

  async addTrackToPlaylist(
    token: string,
    playlistId: string,
    trackUri: string,
  ): Promise<SpotifyAddToPlaylistResult> {
    const encodedPlaylistId = encodeURIComponent(playlistId);
    const data = await this.request<RawPlaylistSnapshotResponse>(
      token,
      `/playlists/${encodedPlaylistId}/tracks`,
      {
        method: 'POST',
        body: JSON.stringify({ uris: [trackUri] }),
      },
    );

    return {
      snapshotId:
        typeof data?.snapshot_id === 'string' ? data.snapshot_id : '',
    };
  }

  async likeTrack(token: string, trackId: string): Promise<void> {
    await this.request<void>(token, '/me/tracks', {
      method: 'PUT',
      body: JSON.stringify({ ids: [trackId] }),
    });
  }
}
