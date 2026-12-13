import { Module, OnModuleInit } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { NodeRegistry } from '../../nodes/node-registry.service';
import { OauthModule } from '../../oauth/oauth.module';
import { OAuthProviderRegistry } from '../../oauth/providers/oauth-provider.registry';
import { buildGithubOAuthProvider } from './github-oauth.provider';
import { GithubClient } from './github.client';
import {
  GithubAddReaction,
  GithubCreateCommentReaction,
  GithubCreateIssueReaction,
  GithubCreateReleaseReaction,
  GithubIssueOpenedAction,
  GithubPullRequestOpenedAction,
  GithubReleasePublishedAction,
} from './github.nodes';

/** Registers the GitHub node types, OAuth provider, and exposes the GitHub API client. */
@Module({
  imports: [ConfigModule, OauthModule],
  providers: [
    GithubClient,
    GithubIssueOpenedAction,
    GithubPullRequestOpenedAction,
    GithubReleasePublishedAction,
    GithubCreateIssueReaction,
    GithubCreateCommentReaction,
    GithubCreateReleaseReaction,
    GithubAddReaction,
  ],
  exports: [GithubClient],
})
export class GithubModule implements OnModuleInit {
  constructor(
    private readonly config: ConfigService,
    private readonly oauthProviderRegistry: OAuthProviderRegistry,
    private readonly registry: NodeRegistry,
    private readonly issueOpened: GithubIssueOpenedAction,
    private readonly pullRequestOpened: GithubPullRequestOpenedAction,
    private readonly releasePublished: GithubReleasePublishedAction,
    private readonly createIssue: GithubCreateIssueReaction,
    private readonly createComment: GithubCreateCommentReaction,
    private readonly createRelease: GithubCreateReleaseReaction,
    private readonly addReaction: GithubAddReaction,
  ) {}

  onModuleInit(): void {
    this.registry.register(this.issueOpened);
    this.registry.register(this.pullRequestOpened);
    this.registry.register(this.releasePublished);
    this.registry.register(this.createIssue);
    this.registry.register(this.createComment);
    this.registry.register(this.createRelease);
    this.registry.register(this.addReaction);

    const oauthProvider = buildGithubOAuthProvider(this.config);
    if (oauthProvider) {
      this.oauthProviderRegistry.register(oauthProvider);
    } else {
      this.oauthProviderRegistry.markUnavailable('github');
    }
  }
}
