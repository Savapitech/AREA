import { Module, OnModuleInit } from '@nestjs/common';
import { NodeRegistry } from '../../nodes/node-registry.service';
import { GithubClient } from './github.client';
import {
  GithubIssueOpenedAction,
  GithubPullRequestOpenedAction,
  GithubReleasePublishedAction,
} from './github.nodes';

/** Registers the GitHub node types and exposes the GitHub API client. */
@Module({
  providers: [
    GithubClient,
    GithubIssueOpenedAction,
    GithubPullRequestOpenedAction,
    GithubReleasePublishedAction,
  ],
  exports: [GithubClient],
})
export class GithubModule implements OnModuleInit {
  constructor(
    private readonly registry: NodeRegistry,
    private readonly issueOpened: GithubIssueOpenedAction,
    private readonly pullRequestOpened: GithubPullRequestOpenedAction,
    private readonly releasePublished: GithubReleasePublishedAction,
  ) {}

  onModuleInit(): void {
    this.registry.register(this.issueOpened);
    this.registry.register(this.pullRequestOpened);
    this.registry.register(this.releasePublished);
  }
}
