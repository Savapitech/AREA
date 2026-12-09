import { Injectable } from '@nestjs/common';
import {
  checkParams,
  type NodeInput,
  type NodeOutput,
  type NodeType,
  type ParamSpec,
} from '../../nodes/node-type';

const OWNER_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
const REPO_PATTERN = /^[A-Za-z0-9._-]{1,100}$/;

const REPO_PARAMS = [
  {
    name: 'owner',
    type: 'string',
    required: true,
    description: 'Owner of the repository.',
  },
  {
    name: 'repo',
    type: 'string',
    required: true,
    description: 'Name of the repository.',
  },
] as const;

function validateRepoConfig(
  params: readonly ParamSpec[],
  config: Record<string, unknown>,
): string[] {
  const errors = checkParams(params, config);

  if (
    typeof config.owner === 'string' &&
    config.owner !== '' &&
    !OWNER_PATTERN.test(config.owner)
  ) {
    errors.push('owner must be a valid GitHub username or organization');
  }

  if (
    typeof config.repo === 'string' &&
    config.repo !== '' &&
    (config.repo === '.' ||
      config.repo === '..' ||
      !REPO_PATTERN.test(config.repo))
  ) {
    errors.push('repo must be a valid GitHub repository name');
  }

  return errors;
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function asNumber(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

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
    return validateRepoConfig(this.params, config);
  }

  async execute({ event }: NodeInput): Promise<NodeOutput> {
    return {
      number: asNumber(event?.number),
      title: asString(event?.title),
      body: asString(event?.body),
      url: asString(event?.url),
      author: asString(event?.author),
    };
  }
}

/** Fires when a new pull request is opened in a GitHub repository. */
@Injectable()
export class GithubPullRequestOpenedAction implements NodeType {
  readonly service = 'github';
  readonly operation = 'pull_request_opened';
  readonly kind = 'action';
  readonly description =
    'Fires when a new pull request is opened in a repository.';
  readonly params = REPO_PARAMS;
  readonly outputKeys = ['number', 'title', 'body', 'url', 'author'];

  validate(config: Record<string, unknown>): string[] {
    return validateRepoConfig(this.params, config);
  }

  async execute({ event }: NodeInput): Promise<NodeOutput> {
    return {
      number: asNumber(event?.number),
      title: asString(event?.title),
      body: asString(event?.body),
      url: asString(event?.url),
      author: asString(event?.author),
    };
  }
}

/** Fires when a new release is published in a GitHub repository. */
@Injectable()
export class GithubReleasePublishedAction implements NodeType {
  readonly service = 'github';
  readonly operation = 'release_published';
  readonly kind = 'action';
  readonly description =
    'Fires when a new release is published in a repository.';
  readonly params = REPO_PARAMS;
  readonly outputKeys = ['tagName', 'name', 'body', 'url', 'author'];

  validate(config: Record<string, unknown>): string[] {
    return validateRepoConfig(this.params, config);
  }

  async execute({ event }: NodeInput): Promise<NodeOutput> {
    return {
      tagName: asString(event?.tagName),
      name: asString(event?.name),
      body: asString(event?.body),
      url: asString(event?.url),
      author: asString(event?.author),
    };
  }
}
