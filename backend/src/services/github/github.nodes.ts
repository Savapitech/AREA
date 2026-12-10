import { Injectable } from '@nestjs/common';
import {
  checkParams,
  type NodeInput,
  type NodeOutput,
  type NodeType,
  type ParamSpec,
} from '../../nodes/node-type';
import { OAuthConnectionService } from '../../oauth/oauth-connection.service';
import { GithubClient } from './github.client';
import { PollInput, PolledEvent } from '../../nodes/node-type';

const OWNER_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
const REPO_PATTERN = /^[A-Za-z0-9._-]{1,100}$/;

const VALID_REACTIONS = new Set([
  '+1',
  '-1',
  'laugh',
  'confused',
  'heart',
  'hooray',
  'rocket',
  'eyes',
]);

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

function isValidOwner(owner: string): boolean {
  return OWNER_PATTERN.test(owner);
}

function isValidRepo(repo: string): boolean {
  if (repo === '.' || repo === '..') {
    return false;
  }
  return REPO_PATTERN.test(repo);
}

function validateRepoConfig(
  params: readonly ParamSpec[],
  config: Record<string, unknown>,
  allowKeyPaths = false,
): string[] {
  const errors = checkParams(params, config);

  if (typeof config.owner === 'string' && config.owner !== '') {
    const skipOwnerCheck = allowKeyPaths && config.owner.includes('{{');
    if (!skipOwnerCheck && !isValidOwner(config.owner)) {
      errors.push('owner must be a valid GitHub username or organization');
    }
  }

  if (typeof config.repo === 'string' && config.repo !== '') {
    const skipRepoCheck = allowKeyPaths && config.repo.includes('{{');
    if (!skipRepoCheck && !isValidRepo(config.repo)) {
      errors.push('repo must be a valid GitHub repository name');
    }
  }

  return errors;
}

function assertSafeRepoTarget(owner: string, repo: string): void {
  if (!isValidOwner(owner)) {
    throw new Error('Invalid GitHub repository owner');
  }
  if (!isValidRepo(repo)) {
    throw new Error('Invalid GitHub repository name');
  }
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

  constructor(
    private readonly githubClient: GithubClient,
    private readonly oauthConnection: OAuthConnectionService,
  ) {}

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

  async poll({ config, userId }: PollInput): Promise<PolledEvent[]> {
    const owner = asString(config.owner).trim();
    const repo = asString(config.repo).trim();
    assertSafeRepoTarget(owner, repo);

    const token = await this.oauthConnection.getValidAccessToken(
      userId,
      'github',
    );
    const issues = await this.githubClient.getIssues(token, owner, repo);

    return issues.map((issue) => ({
      id: issue.id,
      payload: {
        number: issue.number,
        title: issue.title,
        body: issue.body,
        url: issue.url,
        author: issue.author,
      },
    }));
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

  constructor(
    private readonly githubClient: GithubClient,
    private readonly oauthConnection: OAuthConnectionService,
  ) {}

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

  async poll({ config, userId }: PollInput): Promise<PolledEvent[]> {
    const owner = asString(config.owner).trim();
    const repo = asString(config.repo).trim();
    assertSafeRepoTarget(owner, repo);

    const token = await this.oauthConnection.getValidAccessToken(
      userId,
      'github',
    );
    const pulls = await this.githubClient.getPullRequests(token, owner, repo);

    return pulls.map((pr) => ({
      id: pr.id,
      payload: {
        number: pr.number,
        title: pr.title,
        body: pr.body,
        url: pr.url,
        author: pr.author,
      },
    }));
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

  constructor(
    private readonly githubClient: GithubClient,
    private readonly oauthConnection: OAuthConnectionService,
  ) {}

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

  async poll({ config, userId }: PollInput): Promise<PolledEvent[]> {
    const owner = asString(config.owner).trim();
    const repo = asString(config.repo).trim();
    assertSafeRepoTarget(owner, repo);

    const token = await this.oauthConnection.getValidAccessToken(
      userId,
      'github',
    );
    const releases = await this.githubClient.getReleases(token, owner, repo);

    return releases.map((release) => ({
      id: release.id,
      payload: {
        tagName: release.tagName,
        name: release.name,
        body: release.body,
        url: release.url,
        author: release.author,
      },
    }));
  }
}

/** Creates a new issue in a GitHub repository. */
@Injectable()
export class GithubCreateIssueReaction implements NodeType {
  readonly service = 'github';
  readonly operation = 'create_issue';
  readonly kind = 'reaction';
  readonly description = 'Creates an issue in a GitHub repository.';
  readonly params = [
    ...REPO_PARAMS,
    {
      name: 'title',
      type: 'string',
      required: true,
      description: 'Title of the issue.',
    },
    {
      name: 'body',
      type: 'string',
      required: false,
      description: 'Description of the issue.',
    },
  ] as const;
  readonly outputKeys = ['number', 'title', 'url'];

  constructor(
    private readonly githubClient: GithubClient,
    private readonly oauthConnection: OAuthConnectionService,
  ) {}

  validate(config: Record<string, unknown>): string[] {
    const errors = validateRepoConfig(this.params, config, true);

    if (
      typeof config.title === 'string' &&
      config.title !== '' &&
      config.title.trim() === ''
    ) {
      errors.push('title must not be blank');
    }

    return errors;
  }

  async execute({ config, userId }: NodeInput): Promise<NodeOutput> {
    const owner = asString(config.owner).trim();
    const repo = asString(config.repo).trim();
    const title = asString(config.title).trim();
    const body = asString(config.body);

    assertSafeRepoTarget(owner, repo);
    if (!title) {
      throw new Error('Issue title is required');
    }

    const token = await this.oauthConnection.getValidAccessToken(
      userId,
      'github',
    );
    const issue = await this.githubClient.createIssue(token, owner, repo, {
      title,
      body,
    });

    return {
      number: issue.number,
      title: issue.title,
      url: issue.url,
    };
  }
}

/** Posts a comment on an issue or pull request in a GitHub repository. */
@Injectable()
export class GithubCreateCommentReaction implements NodeType {
  readonly service = 'github';
  readonly operation = 'create_comment';
  readonly kind = 'reaction';
  readonly description =
    'Posts a comment on an issue or pull request in a repository.';
  readonly params = [
    ...REPO_PARAMS,
    {
      name: 'number',
      type: 'number',
      required: true,
      description: 'Issue or pull request number.',
    },
    {
      name: 'body',
      type: 'string',
      required: true,
      description: 'Comment text.',
    },
  ] as const;
  readonly outputKeys = ['id', 'body', 'url'];

  constructor(
    private readonly githubClient: GithubClient,
    private readonly oauthConnection: OAuthConnectionService,
  ) {}

  validate(config: Record<string, unknown>): string[] {
    const errors = validateRepoConfig(this.params, config, true);

    if (typeof config.number === 'number') {
      if (!Number.isInteger(config.number) || config.number <= 0) {
        errors.push('number must be a positive integer');
      }
    }

    if (
      typeof config.body === 'string' &&
      config.body !== '' &&
      config.body.trim() === ''
    ) {
      errors.push('body must not be blank');
    }

    return errors;
  }

  async execute({ config, userId }: NodeInput): Promise<NodeOutput> {
    const owner = asString(config.owner).trim();
    const repo = asString(config.repo).trim();
    const issueNumber = Number(config.number);
    const body = asString(config.body);

    assertSafeRepoTarget(owner, repo);
    if (!Number.isInteger(issueNumber) || issueNumber <= 0) {
      throw new Error('number must be a positive integer');
    }
    if (!body.trim()) {
      throw new Error('Comment body is required');
    }

    const token = await this.oauthConnection.getValidAccessToken(
      userId,
      'github',
    );
    const comment = await this.githubClient.createComment(
      token,
      owner,
      repo,
      issueNumber,
      body,
    );

    return {
      id: comment.id,
      body: comment.body,
      url: comment.url,
    };
  }
}

/** Creates and publishes a new release in a GitHub repository. */
@Injectable()
export class GithubCreateReleaseReaction implements NodeType {
  readonly service = 'github';
  readonly operation = 'create_release';
  readonly kind = 'reaction';
  readonly description = 'Creates a release in a GitHub repository.';
  readonly params = [
    ...REPO_PARAMS,
    {
      name: 'tagName',
      type: 'string',
      required: true,
      description: 'Git tag name for the release (for example v1.0.0).',
    },
    {
      name: 'name',
      type: 'string',
      required: false,
      description: 'Title of the release.',
    },
    {
      name: 'body',
      type: 'string',
      required: false,
      description: 'Description of the release.',
    },
  ] as const;
  readonly outputKeys = ['tagName', 'name', 'url'];

  constructor(
    private readonly githubClient: GithubClient,
    private readonly oauthConnection: OAuthConnectionService,
  ) {}

  validate(config: Record<string, unknown>): string[] {
    return validateRepoConfig(this.params, config, true);
  }

  async execute({ config, userId }: NodeInput): Promise<NodeOutput> {
    const owner = asString(config.owner).trim();
    const repo = asString(config.repo).trim();
    const tagName = asString(config.tagName).trim();
    const name = asString(config.name);
    const body = asString(config.body);

    assertSafeRepoTarget(owner, repo);
    if (!tagName) {
      throw new Error('Release tagName is required');
    }

    const token = await this.oauthConnection.getValidAccessToken(
      userId,
      'github',
    );
    const release = await this.githubClient.createRelease(token, owner, repo, {
      tagName,
      name: name || tagName,
      body,
    });

    return {
      tagName: release.tagName,
      name: release.name,
      url: release.url,
    };
  }
}

/** Adds an emoji reaction to a pull request or issue on GitHub. */
@Injectable()
export class GithubAddReaction implements NodeType {
  readonly service = 'github';
  readonly operation = 'add_reaction';
  readonly kind = 'reaction';
  readonly description =
    'Adds an emoji reaction to a pull request or issue in a repository.';
  readonly params = [
    ...REPO_PARAMS,
    {
      name: 'number',
      type: 'number',
      required: true,
      description: 'Pull request or issue number.',
    },
    {
      name: 'reaction',
      type: 'string',
      required: true,
      description:
        'Reaction emoji (+1, -1, laugh, confused, heart, hooray, rocket, eyes).',
    },
  ] as const;
  readonly outputKeys = ['id', 'reaction'];

  constructor(
    private readonly githubClient: GithubClient,
    private readonly oauthConnection: OAuthConnectionService,
  ) {}

  validate(config: Record<string, unknown>): string[] {
    const errors = validateRepoConfig(this.params, config, true);

    if (typeof config.number === 'number') {
      if (!Number.isInteger(config.number) || config.number <= 0) {
        errors.push('number must be a positive integer');
      }
    }

    if (
      typeof config.reaction === 'string' &&
      config.reaction !== '' &&
      !config.reaction.includes('{{')
    ) {
      if (!VALID_REACTIONS.has(config.reaction)) {
        errors.push(
          'reaction must be one of: +1, -1, laugh, confused, heart, hooray, rocket, eyes',
        );
      }
    }

    return errors;
  }

  async execute({ config, userId }: NodeInput): Promise<NodeOutput> {
    const owner = asString(config.owner).trim();
    const repo = asString(config.repo).trim();
    const issueNumber = Number(config.number);
    const reaction = asString(config.reaction).trim();

    assertSafeRepoTarget(owner, repo);
    if (!Number.isInteger(issueNumber) || issueNumber <= 0) {
      throw new Error('number must be a positive integer');
    }
    if (!VALID_REACTIONS.has(reaction)) {
      throw new Error('Invalid GitHub reaction emoji');
    }

    const token = await this.oauthConnection.getValidAccessToken(
      userId,
      'github',
    );
    const result = await this.githubClient.addReaction(
      token,
      owner,
      repo,
      issueNumber,
      reaction,
    );

    return {
      id: result.id,
      reaction: result.reaction,
    };
  }
}
