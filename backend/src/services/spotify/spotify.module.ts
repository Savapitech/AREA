import { Module, OnModuleInit } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { NodeRegistry } from '../../nodes/node-registry.service';
import { OauthModule } from '../../oauth/oauth.module';
import { OAuthProviderRegistry } from '../../oauth/providers/oauth-provider.registry';
import { buildSpotifyOAuthProvider } from './spotify-oauth.provider';
import { SpotifyClient } from './spotify.client';
import {
  SpotifyAddTrackToPlaylistReaction,
  SpotifyLikeTrackReaction,
  SpotifyTrackLikedAction,
} from './spotify.nodes';

/** Registers the Spotify node types, OAuth provider, and exposes the Spotify API client. */
@Module({
  imports: [ConfigModule, OauthModule],
  providers: [
    SpotifyClient,
    SpotifyTrackLikedAction,
    SpotifyAddTrackToPlaylistReaction,
    SpotifyLikeTrackReaction,
  ],
  exports: [SpotifyClient],
})
export class SpotifyModule implements OnModuleInit {
  constructor(
    private readonly config: ConfigService,
    private readonly oauthProviderRegistry: OAuthProviderRegistry,
    private readonly registry: NodeRegistry,
    private readonly trackLiked: SpotifyTrackLikedAction,
    private readonly addTrackToPlaylist: SpotifyAddTrackToPlaylistReaction,
    private readonly likeTrack: SpotifyLikeTrackReaction,
  ) {}

  onModuleInit(): void {
    this.registry.register(this.trackLiked);
    this.registry.register(this.addTrackToPlaylist);
    this.registry.register(this.likeTrack);

    const oauthProvider = buildSpotifyOAuthProvider(this.config);
    if (oauthProvider) {
      this.oauthProviderRegistry.register(oauthProvider);
    } else {
      this.oauthProviderRegistry.markUnavailable('spotify');
    }
  }
}
