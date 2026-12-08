import { Module, OnModuleInit } from '@nestjs/common';
import { NodeRegistry } from '../../nodes/node-registry.service';
import { GithubIssueOpenedAction, GithubPullRequestOpenedAction, GithubReleasePublishedAction} from './github.nodes';

/** Node types without a third party, for tests and demonstrations. */
@Module({
  providers: [GithubIssueOpenedAction, GithubPullRequestOpenedAction, GithubReleasePublishedAction],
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
