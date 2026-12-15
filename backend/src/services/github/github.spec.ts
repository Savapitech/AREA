import { Global, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { NodesModule } from '../../nodes/nodes.module';
import { NodeRegistry } from '../../nodes/node-registry.service';
import { OAuthConnectionService } from '../../oauth/oauth-connection.service';
import { OAuthProviderRegistry } from '../../oauth/providers/oauth-provider.registry';
import { buildGithubOAuthProvider } from './github-oauth.provider';
import { GithubClient } from './github.client';
import { GithubModule } from './github.module';
import {
  GithubAddReaction,
  GithubCreateCommentReaction,
  GithubCreateIssueReaction,
  GithubCreateReleaseReaction,
  GithubIssueOpenedAction,
  GithubPullRequestOpenedAction,
  GithubReleasePublishedAction,
} from './github.nodes';
import { GoogleAuthService } from '../../auth/google/google-auth.service';


function requestUrl(input: string | URL | Request): string {
  if (typeof input === 'string') {
    return input;
  }
  if (input instanceof URL) {
    return input.toString();
  }
  return input.url;
}

describe('GithubClient', () => {
  const originalFetch = global.fetch;
  let client: GithubClient;
  let fetchSpy: jest.SpiedFunction<typeof fetch>;

  beforeEach(() => {
    global.fetch = originalFetch;
    client = new GithubClient();
    fetchSpy = jest.spyOn(global, 'fetch');
  });

  afterEach(() => {
    fetchSpy.mockRestore();
    global.fetch = originalFetch;
  });

  it('fetches all issues sorted by creation date, filters out pull requests, and exposes createdAt', async () => {
    fetchSpy.mockResolvedValueOnce(
      Response.json([
        {
          id: 101,
          number: 1,
          title: 'Real issue',
          body: 'Issue body',
          html_url: 'https://github.com/Savapitech/AREA/issues/1',
          user: { login: 'alice' },
          created_at: '2026-12-08T10:00:00Z',
        },
        {
          id: 102,
          number: 2,
          title: 'PR disguised as issue',
          body: null,
          html_url: 'https://github.com/Savapitech/AREA/pull/2',
          user: { login: 'bob' },
          created_at: '2026-12-08T11:00:00Z',
          pull_request: {
            url: 'https://api.github.com/repos/Savapitech/AREA/pulls/2',
          },
        },
      ]),
    );

    const issues = await client.getIssues('gh-token', 'Savapitech', 'AREA');

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [input, init] = fetchSpy.mock.calls[0];
    expect(requestUrl(input)).toBe(
      'https://api.github.com/repos/Savapitech/AREA/issues?state=all&sort=created&direction=desc',
    );
    expect(init?.signal).toBeInstanceOf(AbortSignal);

    const headers = new Headers(init?.headers);
    expect(headers.get('Authorization')).toBe('Bearer gh-token');
    expect(headers.get('Accept')).toBe('application/vnd.github+json');
    expect(headers.get('User-Agent')).toBe('AREA-App');

    expect(issues).toEqual([
      {
        id: '101',
        number: 1,
        title: 'Real issue',
        body: 'Issue body',
        url: 'https://github.com/Savapitech/AREA/issues/1',
        author: 'alice',
        createdAt: '2026-12-08T10:00:00Z',
      },
    ]);
  });

  it('fetches all pull requests sorted by creation date and exposes createdAt', async () => {
    fetchSpy.mockResolvedValueOnce(
      Response.json([
        {
          id: 201,
          number: 12,
          title: 'Add GitHub nodes',
          body: null,
          html_url: 'https://github.com/Savapitech/AREA/pull/12',
          user: { login: 'arthur' },
          created_at: '2026-12-08T12:30:00Z',
        },
      ]),
    );

    const pulls = await client.getPullRequests(
      'gh-token',
      'Savapitech',
      'AREA',
    );

    const [input] = fetchSpy.mock.calls[0];
    expect(requestUrl(input)).toBe(
      'https://api.github.com/repos/Savapitech/AREA/pulls?state=all&sort=created&direction=desc',
    );
    expect(pulls).toEqual([
      {
        id: '201',
        number: 12,
        title: 'Add GitHub nodes',
        body: '',
        url: 'https://github.com/Savapitech/AREA/pull/12',
        author: 'arthur',
        createdAt: '2026-12-08T12:30:00Z',
      },
    ]);
  });

  it('filters out draft releases and exposes publishedAt from published_at', async () => {
    fetchSpy.mockResolvedValueOnce(
      Response.json([
        {
          id: 301,
          tag_name: 'v1.0.0-rc1',
          name: 'Draft release',
          body: 'WIP',
          draft: true,
          html_url:
            'https://github.com/Savapitech/AREA/releases/tag/v1.0.0-rc1',
          author: { login: 'arthur' },
          created_at: '2026-12-07T08:00:00Z',
          published_at: null,
        },
        {
          id: 302,
          tag_name: 'v1.0.0',
          name: 'First release',
          body: 'Changelog',
          draft: false,
          html_url: 'https://github.com/Savapitech/AREA/releases/tag/v1.0.0',
          author: { login: 'arthur' },
          created_at: '2026-12-07T09:00:00Z',
          published_at: '2026-12-08T15:45:00Z',
        },
      ]),
    );

    const releases = await client.getReleases('gh-token', 'Savapitech', 'AREA');

    expect(releases).toEqual([
      {
        id: '302',
        tagName: 'v1.0.0',
        name: 'First release',
        body: 'Changelog',
        url: 'https://github.com/Savapitech/AREA/releases/tag/v1.0.0',
        author: 'arthur',
        publishedAt: '2026-12-08T15:45:00Z',
      },
    ]);
  });

  it('encodes owner and repo segments in request URLs', async () => {
    fetchSpy.mockResolvedValueOnce(Response.json([]));

    await client.getIssues('gh-token', 'a/b', '../secret');

    const [input] = fetchSpy.mock.calls[0];
    expect(requestUrl(input)).toBe(
      'https://api.github.com/repos/a%2Fb/..%2Fsecret/issues?state=all&sort=created&direction=desc',
    );
  });

  it('preserves Headers instances passed to request while setting auth headers', async () => {
    fetchSpy.mockResolvedValueOnce(Response.json({ ok: true }));

    const customHeaders = new Headers({ 'X-GitHub-Api-Version': '2022-11-28' });
    await (
      client as unknown as {
        request: <T>(
          token: string,
          path: string,
          init?: RequestInit,
        ) => Promise<T>;
      }
    ).request('gh-token', '/user', { headers: customHeaders });

    const [, init] = fetchSpy.mock.calls[0];
    const sentHeaders = new Headers(init?.headers);
    expect(sentHeaders.get('X-GitHub-Api-Version')).toBe('2022-11-28');
    expect(sentHeaders.get('Authorization')).toBe('Bearer gh-token');
  });

  it('throws a descriptive error on non-2xx GitHub responses', async () => {
    fetchSpy.mockResolvedValueOnce(
      new Response('Bad credentials', { status: 401 }),
    );

    await expect(
      client.getIssues('bad-token', 'Savapitech', 'AREA'),
    ).rejects.toThrow('GitHub API error 401: Bad credentials');
  });

  it('creates an issue on GitHub via POST /repos/{owner}/{repo}/issues', async () => {
    fetchSpy.mockResolvedValueOnce(
      Response.json({
        id: 601,
        number: 88,
        title: 'Bug in workflow runner',
        body: 'Steps to reproduce',
        html_url: 'https://github.com/Savapitech/AREA/issues/88',
        user: { login: 'arthur' },
        created_at: '2026-12-10T10:00:00Z',
      }),
    );

    const issue = await client.createIssue('gh-token', 'Savapitech', 'AREA', {
      title: 'Bug in workflow runner',
      body: 'Steps to reproduce',
    });

    const [input, init] = fetchSpy.mock.calls[0];
    expect(requestUrl(input)).toBe(
      'https://api.github.com/repos/Savapitech/AREA/issues',
    );
    expect(init?.method).toBe('POST');
    expect(
      JSON.parse(typeof init?.body === 'string' ? init.body : '{}'),
    ).toEqual({
      title: 'Bug in workflow runner',
      body: 'Steps to reproduce',
    });
    expect(issue).toEqual({
      id: '601',
      number: 88,
      title: 'Bug in workflow runner',
      body: 'Steps to reproduce',
      url: 'https://github.com/Savapitech/AREA/issues/88',
      author: 'arthur',
      createdAt: '2026-12-10T10:00:00Z',
    });
  });

  it('creates a comment on an issue or PR via POST /repos/{owner}/{repo}/issues/{number}/comments', async () => {
    fetchSpy.mockResolvedValueOnce(
      Response.json({
        id: 701,
        body: 'Thanks for opening this!',
        html_url:
          'https://github.com/Savapitech/AREA/issues/88#issuecomment-701',
        user: { login: 'arthur' },
        created_at: '2026-12-10T10:05:00Z',
      }),
    );

    const comment = await client.createComment(
      'gh-token',
      'Savapitech',
      'AREA',
      88,
      'Thanks for opening this!',
    );

    const [input, init] = fetchSpy.mock.calls[0];
    expect(requestUrl(input)).toBe(
      'https://api.github.com/repos/Savapitech/AREA/issues/88/comments',
    );
    expect(init?.method).toBe('POST');
    expect(
      JSON.parse(typeof init?.body === 'string' ? init.body : '{}'),
    ).toEqual({
      body: 'Thanks for opening this!',
    });
    expect(comment).toEqual({
      id: '701',
      body: 'Thanks for opening this!',
      url: 'https://github.com/Savapitech/AREA/issues/88#issuecomment-701',
      author: 'arthur',
      createdAt: '2026-12-10T10:05:00Z',
    });
  });

  it('creates a non-draft release on GitHub via POST /repos/{owner}/{repo}/releases', async () => {
    fetchSpy.mockResolvedValueOnce(
      Response.json({
        id: 401,
        tag_name: 'v1.2.0',
        name: 'Release v1.2.0',
        body: 'Changelog notes',
        html_url: 'https://github.com/Savapitech/AREA/releases/tag/v1.2.0',
        author: { login: 'arthur' },
        published_at: '2026-12-10T00:10:00Z',
      }),
    );

    const release = await client.createRelease(
      'gh-token',
      'Savapitech',
      'AREA',
      {
        tagName: 'v1.2.0',
        name: 'Release v1.2.0',
        body: 'Changelog notes',
      },
    );

    const [input, init] = fetchSpy.mock.calls[0];
    expect(requestUrl(input)).toBe(
      'https://api.github.com/repos/Savapitech/AREA/releases',
    );
    expect(init?.method).toBe('POST');
    expect(
      JSON.parse(typeof init?.body === 'string' ? init.body : '{}'),
    ).toEqual({
      tag_name: 'v1.2.0',
      name: 'Release v1.2.0',
      body: 'Changelog notes',
      draft: false,
    });
    expect(release).toEqual({
      id: '401',
      tagName: 'v1.2.0',
      name: 'Release v1.2.0',
      body: 'Changelog notes',
      url: 'https://github.com/Savapitech/AREA/releases/tag/v1.2.0',
      author: 'arthur',
      publishedAt: '2026-12-10T00:10:00Z',
    });
  });

  it('adds an emoji reaction to a PR or issue via POST /repos/{owner}/{repo}/issues/{number}/reactions', async () => {
    fetchSpy.mockResolvedValueOnce(
      Response.json({
        id: 501,
        content: 'rocket',
      }),
    );

    const result = await client.addReaction(
      'gh-token',
      'Savapitech',
      'AREA',
      42,
      'rocket',
    );

    const [input, init] = fetchSpy.mock.calls[0];
    expect(requestUrl(input)).toBe(
      'https://api.github.com/repos/Savapitech/AREA/issues/42/reactions',
    );
    expect(init?.method).toBe('POST');
    expect(
      JSON.parse(typeof init?.body === 'string' ? init.body : '{}'),
    ).toEqual({
      content: 'rocket',
    });
    expect(result).toEqual({
      id: '501',
      reaction: 'rocket',
    });
  });
});

describe('GitHub Action nodes', () => {
  const dummyClient = {} as GithubClient;
  const dummyOAuth = {} as OAuthConnectionService;

  const issueOpened = new GithubIssueOpenedAction(dummyClient, dummyOAuth);
  const prOpened = new GithubPullRequestOpenedAction(dummyClient, dummyOAuth);
  const releasePublished = new GithubReleasePublishedAction(
    dummyClient,
    dummyOAuth,
  );
  const nodes = [issueOpened, prOpened, releasePublished] as const;

  it.each(nodes)(
    'accepts valid owner and repo parameters for $operation',
    (node) => {
      expect(
        node.validate({ owner: 'Savapitech', repo: 'AREA_2.0-mobile' }),
      ).toEqual([]);
    },
  );

  it.each([
    ['path traversal in owner', { owner: 'x/../../user', repo: 'repos' }],
    ['path traversal in repo', { owner: 'user', repo: 'x/../../user/repos' }],
    ['single dot repo', { owner: 'Savapitech', repo: '.' }],
    ['double dot repo', { owner: 'Savapitech', repo: '..' }],
    ['leading hyphen in owner', { owner: '-Savapitech', repo: 'AREA' }],
    ['trailing hyphen in owner', { owner: 'Savapitech-', repo: 'AREA' }],
    ['whitespace in repo', { owner: 'Savapitech', repo: 'my repo' }],
  ])('rejects malicious or invalid repository payload: %s', (_, payload) => {
    for (const node of nodes) {
      expect(node.validate(payload).length).toBeGreaterThan(0);
    }
  });

  it('returns the exact declared outputKeys with consistent types on GithubIssueOpenedAction', async () => {
    const output = await issueOpened.execute({
      config: { owner: 'Savapitech', repo: 'AREA' },
      event: {
        id: '101',
        number: 42,
        title: 'Bug report',
        body: 'Steps to reproduce',
        url: 'https://github.com/Savapitech/AREA/issues/42',
        author: 'alice',
        createdAt: '2026-12-08T10:00:00Z',
      },
      userId: 'user-1',
    });

    expect(Object.keys(output)).toEqual(issueOpened.outputKeys);
    expect(output).toEqual({
      number: 42,
      title: 'Bug report',
      body: 'Steps to reproduce',
      url: 'https://github.com/Savapitech/AREA/issues/42',
      author: 'alice',
    });

    const fallback = await issueOpened.execute({
      config: { owner: 'Savapitech', repo: 'AREA' },
      userId: 'user-1',
    });
    expect(Object.keys(fallback)).toEqual(issueOpened.outputKeys);
    expect(typeof fallback.number).toBe('number');
    expect(fallback.number).toBe(0);
  });

  it('returns the exact declared outputKeys with consistent types on GithubPullRequestOpenedAction', async () => {
    const output = await prOpened.execute({
      config: { owner: 'Savapitech', repo: 'AREA' },
      event: {
        number: 7,
        title: 'Fix lint',
        body: 'Details',
        url: 'https://github.com/Savapitech/AREA/pull/7',
        author: 'bob',
      },
      userId: 'user-1',
    });

    expect(Object.keys(output)).toEqual(prOpened.outputKeys);
    expect(typeof output.number).toBe('number');
    expect(output.number).toBe(7);
  });

  it('returns the exact declared outputKeys on GithubReleasePublishedAction', async () => {
    const output = await releasePublished.execute({
      config: { owner: 'Savapitech', repo: 'AREA' },
      event: {
        id: '302',
        tagName: 'v1.0.0',
        name: 'Release 1.0.0',
        body: 'Notes',
        url: 'https://github.com/Savapitech/AREA/releases/tag/v1.0.0',
        author: 'arthur',
        publishedAt: '2026-12-08T15:45:00Z',
      },
      userId: 'user-1',
    });

    expect(Object.keys(output)).toEqual(releasePublished.outputKeys);
    expect(output).toEqual({
      tagName: 'v1.0.0',
      name: 'Release 1.0.0',
      body: 'Notes',
      url: 'https://github.com/Savapitech/AREA/releases/tag/v1.0.0',
      author: 'arthur',
    });
  });
});

describe('GitHub REAction nodes', () => {
  it('validates and executes GithubCreateIssueReaction using the user OAuth token', async () => {
    const createIssueMock = jest.fn().mockResolvedValue({
      id: '601',
      number: 88,
      title: 'Automated issue',
      body: 'Created from AREA',
      url: 'https://github.com/Savapitech/AREA/issues/88',
      author: 'arthur',
      createdAt: '2026-12-10T10:00:00Z',
    });
    const getValidAccessTokenMock = jest
      .fn()
      .mockResolvedValue('user-gh-token');

    const node = new GithubCreateIssueReaction(
      { createIssue: createIssueMock } as unknown as GithubClient,
      {
        getValidAccessToken: getValidAccessTokenMock,
      } as unknown as OAuthConnectionService,
    );

    expect(
      node.validate({
        owner: 'Savapitech',
        repo: 'AREA',
        title: 'Automated issue',
        body: 'Created from AREA',
      }),
    ).toEqual([]);
    expect(
      node.validate({
        owner: 'Savapitech',
        repo: 'AREA',
        title: '   ',
      }).length,
    ).toBeGreaterThan(0);
    expect(
      node.validate({
        owner: 'x/../../bad',
        repo: 'AREA',
        title: 'Automated issue',
      }).length,
    ).toBeGreaterThan(0);

    const output = await node.execute({
      config: {
        owner: 'Savapitech',
        repo: 'AREA',
        title: 'Automated issue',
        body: 'Created from AREA',
      },
      userId: 'user-42',
    });

    expect(getValidAccessTokenMock).toHaveBeenCalledWith('user-42', 'github');
    expect(createIssueMock).toHaveBeenCalledWith(
      'user-gh-token',
      'Savapitech',
      'AREA',
      {
        title: 'Automated issue',
        body: 'Created from AREA',
      },
    );
    expect(Object.keys(output)).toEqual(node.outputKeys);
    expect(output).toEqual({
      number: 88,
      title: 'Automated issue',
      url: 'https://github.com/Savapitech/AREA/issues/88',
    });
  });

  it('validates and executes GithubCreateCommentReaction on an issue or pull request', async () => {
    const createCommentMock = jest.fn().mockResolvedValue({
      id: '701',
      body: 'Automated comment',
      url: 'https://github.com/Savapitech/AREA/issues/88#issuecomment-701',
      author: 'arthur',
      createdAt: '2026-12-10T10:05:00Z',
    });
    const getValidAccessTokenMock = jest
      .fn()
      .mockResolvedValue('user-gh-token');

    const node = new GithubCreateCommentReaction(
      { createComment: createCommentMock } as unknown as GithubClient,
      {
        getValidAccessToken: getValidAccessTokenMock,
      } as unknown as OAuthConnectionService,
    );

    expect(
      node.validate({
        owner: 'Savapitech',
        repo: 'AREA',
        number: 88,
        body: 'Automated comment',
      }),
    ).toEqual([]);
    expect(
      node.validate({
        owner: 'Savapitech',
        repo: 'AREA',
        number: '{{ trigger.number }}',
        body: 'Hello {{ trigger.author }}',
      }),
    ).toEqual([]);
    expect(
      node.validate({
        owner: 'Savapitech',
        repo: 'AREA',
        number: 0,
        body: 'Automated comment',
      }).length,
    ).toBeGreaterThan(0);
    expect(
      node.validate({
        owner: 'Savapitech',
        repo: 'AREA',
        number: 88,
        body: '   ',
      }).length,
    ).toBeGreaterThan(0);

    const output = await node.execute({
      config: {
        owner: 'Savapitech',
        repo: 'AREA',
        number: '88',
        body: 'Automated comment',
      },
      userId: 'user-42',
    });

    expect(getValidAccessTokenMock).toHaveBeenCalledWith('user-42', 'github');
    expect(createCommentMock).toHaveBeenCalledWith(
      'user-gh-token',
      'Savapitech',
      'AREA',
      88,
      'Automated comment',
    );
    expect(Object.keys(output)).toEqual(node.outputKeys);
    expect(output).toEqual({
      id: '701',
      body: 'Automated comment',
      url: 'https://github.com/Savapitech/AREA/issues/88#issuecomment-701',
    });
  });
  it('validates and executes GithubCreateReleaseReaction using the user OAuth token', async () => {
    const createReleaseMock = jest.fn().mockResolvedValue({
      id: '401',
      tagName: 'v2.0.0',
      name: 'v2.0.0',
      body: 'Release notes',
      url: 'https://github.com/Savapitech/AREA/releases/tag/v2.0.0',
      author: 'arthur',
      publishedAt: '2026-12-10T00:15:00Z',
    });
    const getValidAccessTokenMock = jest
      .fn()
      .mockResolvedValue('user-gh-token');

    const node = new GithubCreateReleaseReaction(
      { createRelease: createReleaseMock } as unknown as GithubClient,
      {
        getValidAccessToken: getValidAccessTokenMock,
      } as unknown as OAuthConnectionService,
    );

    expect(
      node.validate({
        owner: 'Savapitech',
        repo: 'AREA',
        tagName: 'v2.0.0',
        body: 'Release notes',
      }),
    ).toEqual([]);
    expect(
      node.validate({
        owner: 'x/../../bad',
        repo: 'AREA',
        tagName: 'v2.0.0',
      }).length,
    ).toBeGreaterThan(0);

    const output = await node.execute({
      config: {
        owner: 'Savapitech',
        repo: 'AREA',
        tagName: 'v2.0.0',
        body: 'Release notes',
      },
      userId: 'user-42',
    });

    expect(getValidAccessTokenMock).toHaveBeenCalledWith('user-42', 'github');
    expect(createReleaseMock).toHaveBeenCalledWith(
      'user-gh-token',
      'Savapitech',
      'AREA',
      {
        tagName: 'v2.0.0',
        name: 'v2.0.0',
        body: 'Release notes',
      },
    );
    expect(Object.keys(output)).toEqual(node.outputKeys);
    expect(output).toEqual({
      tagName: 'v2.0.0',
      name: 'v2.0.0',
      url: 'https://github.com/Savapitech/AREA/releases/tag/v2.0.0',
    });
  });

  it('validates and executes GithubAddReaction on a pull request or issue', async () => {
    const addReactionMock = jest.fn().mockResolvedValue({
      id: '501',
      reaction: 'rocket',
    });
    const getValidAccessTokenMock = jest
      .fn()
      .mockResolvedValue('user-gh-token');

    const node = new GithubAddReaction(
      { addReaction: addReactionMock } as unknown as GithubClient,
      {
        getValidAccessToken: getValidAccessTokenMock,
      } as unknown as OAuthConnectionService,
    );

    expect(
      node.validate({
        owner: 'Savapitech',
        repo: 'AREA',
        number: 15,
        reaction: 'rocket',
      }),
    ).toEqual([]);
    expect(
      node.validate({
        owner: 'Savapitech',
        repo: 'AREA',
        number: '{{ trigger.number }}',
        reaction: 'eyes',
      }),
    ).toEqual([]);
    expect(
      node.validate({
        owner: 'Savapitech',
        repo: 'AREA',
        number: 15,
        reaction: 'invalid_emoji',
      }).length,
    ).toBeGreaterThan(0);
    expect(
      node.validate({
        owner: 'Savapitech',
        repo: 'AREA',
        number: 0,
        reaction: 'rocket',
      }).length,
    ).toBeGreaterThan(0);

    const output = await node.execute({
      config: {
        owner: 'Savapitech',
        repo: 'AREA',
        number: 15,
        reaction: 'rocket',
      },
      userId: 'user-42',
    });

    expect(getValidAccessTokenMock).toHaveBeenCalledWith('user-42', 'github');
    expect(addReactionMock).toHaveBeenCalledWith(
      'user-gh-token',
      'Savapitech',
      'AREA',
      15,
      'rocket',
    );
    expect(Object.keys(output)).toEqual(node.outputKeys);
    expect(output).toEqual({
      id: '501',
      reaction: 'rocket',
    });
  });
});

describe('buildGithubOAuthProvider', () => {
  it('builds the GitHub OAuth provider from GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, and API_URL', () => {
    const config = new ConfigService({
      GITHUB_CLIENT_ID: 'gh-client-id',
      GITHUB_CLIENT_SECRET: 'gh-client-secret',
      API_URL: 'http://localhost:3000/',
    });

    const provider = buildGithubOAuthProvider(config);

    expect(provider).toEqual({
      name: 'github',
      authorizationUrl: 'https://github.com/login/oauth/authorize',
      tokenUrl: 'https://github.com/login/oauth/access_token',
      clientId: 'gh-client-id',
      clientSecret: 'gh-client-secret',
      redirectUri: 'http://localhost:3000/oauth/github/callback',
      scopes: ['repo'],
      supportsPkce: true,
      revokeToken: expect.any(Function),
    });
  });

  it('prefers explicit GITHUB_REDIRECT_URI over API_URL when set', () => {
    const config = new ConfigService({
      GITHUB_CLIENT_ID: 'gh-client-id',
      GITHUB_CLIENT_SECRET: 'gh-client-secret',
      API_URL: 'http://localhost:3000',
      GITHUB_REDIRECT_URI: 'https://area.example.com/oauth/github/callback',
    });

    const provider = buildGithubOAuthProvider(config);

    expect(provider?.redirectUri).toBe(
      'https://area.example.com/oauth/github/callback',
    );
  });

  it('returns null without throwing when GitHub credentials are missing or empty', () => {
    const missingBoth = new ConfigService({
      API_URL: 'http://localhost:3000',
    });
    expect(buildGithubOAuthProvider(missingBoth)).toBeNull();

    const emptySecret = new ConfigService({
      GITHUB_CLIENT_ID: 'gh-client-id',
      GITHUB_CLIENT_SECRET: '   ',
      API_URL: 'http://localhost:3000',
    });
    expect(buildGithubOAuthProvider(emptySecret)).toBeNull();
  });

  it('revokes the GitHub access token via DELETE /applications/{client_id}/token with Basic Auth', async () => {
    const originalFetch = global.fetch;
    const fetchSpy = jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    try {
      const config = new ConfigService({
        GITHUB_CLIENT_ID: 'gh-client-id',
        GITHUB_CLIENT_SECRET: 'gh-client-secret',
        API_URL: 'http://localhost:3000',
      });

      const provider = buildGithubOAuthProvider(config);
      expect(provider?.revokeToken).toBeDefined();

      await provider?.revokeToken?.('gho_token_123', 'refresh_token');
      expect(fetchSpy).not.toHaveBeenCalled();

      await provider?.revokeToken?.('gho_token_123', 'access_token');
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      const [input, init] = fetchSpy.mock.calls[0];
      expect(requestUrl(input)).toBe(
        'https://api.github.com/applications/gh-client-id/token',
      );
      expect(init?.method).toBe('DELETE');

      const headers = new Headers(init?.headers);
      const expectedBasic = Buffer.from(
        'gh-client-id:gh-client-secret',
      ).toString('base64');
      expect(headers.get('Authorization')).toBe(`Basic ${expectedBasic}`);
      expect(
        JSON.parse(typeof init?.body === 'string' ? init.body : '{}'),
      ).toEqual({
        access_token: 'gho_token_123',
      });
    } finally {
      fetchSpy.mockRestore();
      global.fetch = originalFetch;
    }
  });
});

describe('GithubModule', () => {
  async function createGithubTestModule(env: Record<string, string>) {
    const fakeDataSource = {
      options: { type: 'postgres' },
      entityMetadatas: [],
      getRepository: () => ({}),
      getTreeRepository: () => ({}),
    };

    @Global()
    @Module({
      providers: [
        { provide: DataSource, useValue: fakeDataSource },
        { provide: getDataSourceToken(), useValue: fakeDataSource },
      ],
      exports: [DataSource, getDataSourceToken()],
    })
    class FakeDatabaseModule {}

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          ignoreEnvVars: true,
          load: [
            () => ({
              JWT_SECRET: 'a'.repeat(64),
              OAUTH_TOKEN_ENCRYPTION_KEY: 'a'.repeat(64),
              API_URL: 'http://localhost:3000',
              SMTP_HOST: 'localhost',
              SMTP_PORT: '1025',
              ...env,
            }),
          ],
        }),
        FakeDatabaseModule,
        NodesModule,
        GithubModule,
      ],
    }).overrideProvider(GoogleAuthService)
      .useValue({ auth: { handler: jest.fn() } })
      .compile()

    await moduleRef.init();
    return moduleRef;
  }

  it('registers all GitHub actions and reactions, exports GithubClient, and skips OAuth registration when credentials are absent', async () => {
    const moduleRef = await createGithubTestModule({
      GITHUB_CLIENT_ID: '',
      GITHUB_CLIENT_SECRET: '',
    });

    const registry = moduleRef.get(NodeRegistry);
    expect(registry.get('github', 'issue_opened')).toBeDefined();
    expect(registry.get('github', 'pull_request_opened')).toBeDefined();
    expect(registry.get('github', 'release_published')).toBeDefined();
    expect(registry.get('github', 'create_issue')).toBeDefined();
    expect(registry.get('github', 'create_comment')).toBeDefined();
    expect(registry.get('github', 'create_release')).toBeDefined();
    expect(registry.get('github', 'add_reaction')).toBeDefined();

    const client = moduleRef.get(GithubClient);
    expect(client).toBeInstanceOf(GithubClient);

    const oauthRegistry = moduleRef.get(OAuthProviderRegistry);
    expect(oauthRegistry.all()).not.toContain('github');
    expect(oauthRegistry.allUnavailable()).toContain('github');

    await moduleRef.close();
  });

  it('registers the github OAuth provider in OAuthProviderRegistry when credentials are configured', async () => {
    const moduleRef = await createGithubTestModule({
      GITHUB_CLIENT_ID: 'gh-client-id',
      GITHUB_CLIENT_SECRET: 'gh-client-secret',
      API_URL: 'http://localhost:3000/',
    });

    const oauthRegistry = moduleRef.get(OAuthProviderRegistry);
    expect(oauthRegistry.all()).toContain('github');
    expect(oauthRegistry.allUnavailable()).not.toContain('github');
    expect(oauthRegistry.get('github')).toEqual({
      name: 'github',
      authorizationUrl: 'https://github.com/login/oauth/authorize',
      tokenUrl: 'https://github.com/login/oauth/access_token',
      clientId: 'gh-client-id',
      clientSecret: 'gh-client-secret',
      redirectUri: 'http://localhost:3000/oauth/github/callback',
      scopes: ['repo'],
      supportsPkce: true,
      revokeToken: expect.any(Function),
    });

    await moduleRef.close();
  });

  it('boots cleanly without registering OAuth when API_URL is a LAN HTTP IP for mobile testing', async () => {
    const moduleRef = await createGithubTestModule({
      GITHUB_CLIENT_ID: 'gh-client-id',
      GITHUB_CLIENT_SECRET: 'gh-client-secret',
      API_URL: 'http://192.168.1.10:3000',
    });

    const registry = moduleRef.get(NodeRegistry);
    expect(registry.get('github', 'issue_opened')).toBeDefined();
    expect(registry.get('github', 'create_issue')).toBeDefined();

    const oauthRegistry = moduleRef.get(OAuthProviderRegistry);
    expect(oauthRegistry.all()).not.toContain('github');
    expect(oauthRegistry.allUnavailable()).toContain('github');

    await moduleRef.close();
  });
});
