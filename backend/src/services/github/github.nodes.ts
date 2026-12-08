import { Injectable } from '@nestjs/common';
import {
  checkParams,
  type NodeInput,
  type NodeOutput,
  type NodeType,
} from '../../nodes/node-type';

const REPO_PARAMS = [
  {
    name: 'owner',  ///owner of the repository
    type: 'string',
    required: true,
    description: 'Owner of the repository.',
  },
  {
    name: 'repo',   ///repository name
    type: 'string',
    required: true,
    description: 'Name of the repository.',
  },
] as const;

/** Fires when a new issue is opened in a GitHub repository. */
@Injectable()
export class GithubIssueOpenedAction implements NodeType {
  readonly service = 'github';
  readonly operation = 'issue_opened';
  readonly kind = 'action';
  readonly description = 'Fires when a new issue is opened in a repository.';
  readonly params = REPO_PARAMS;
  readonly outputKeys = ['number', 'title', 'body', 'url', 'author'];

  validate(config: Record<string, unknown>): string[] {
    return checkParams(this.params, config);
  }

  async execute({ event }: NodeInput): Promise<NodeOutput> {
    return {
      number: event?.number ?? '',
      title: event?.title ?? '',
      body: event?.body ?? '',
      url: event?.url ?? '',
      author: event?.author ?? '',
    };
  }
}

/** Fires when a new pull request is opened in a GitHub repository. */
@Injectable()
export class GithubPullRequestOpenedAction implements NodeType {
  readonly service = 'github';
  readonly operation = 'pull_request_opened';
  readonly kind = 'action';
  readonly description = 'Fires when a new pull request is opened in a repository.';
  readonly params = REPO_PARAMS;
  readonly outputKeys = ['number', 'title', 'body', 'url', 'author'];

  validate(config: Record<string, unknown>): string[] {
    return checkParams(this.params, config);
  }

  async execute({ event }: NodeInput): Promise<NodeOutput> {
    return {
      number: event?.number ?? '',
      title: event?.title ?? '',
      body: event?.body ?? '',
      url: event?.url ?? '',
      author: event?.author ?? '',
    };
  }
}

/** Fires when a new release is published in a GitHub repository. */
@Injectable()
export class GithubReleasePublishedAction implements NodeType {
  readonly service = 'github';
  readonly operation = 'release_published';
  readonly kind = 'action';
  readonly description = 'Fires when a new release is published in a repository.';
  readonly params = REPO_PARAMS;
  readonly outputKeys = ['tagName', 'name', 'body', 'url', 'author'];

  validate(config: Record<string, unknown>): string[] {
    return checkParams(this.params, config);
  }

  async execute({ event }: NodeInput): Promise<NodeOutput> {
    return {
      tagName: event?.tagName ?? '',
      name: event?.name ?? '',
      body: event?.body ?? '',
      url: event?.url ?? '',
      author: event?.author ?? '',
    };
  }
}
