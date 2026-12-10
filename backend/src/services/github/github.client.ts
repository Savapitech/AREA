import { Injectable } from '@nestjs/common';
import { thirdPartyFetch } from '../../common/third-party-fetch';

const GITHUB_API = 'https://api.github.com';

export interface GithubIssueItem {
  id: string;
  number: number;
  title: string;
  body: string;
  url: string;
  author: string;
  createdAt: string;
}

export interface GithubReleaseItem {
  id: string;
  tagName: string;
  name: string;
  body: string;
  url: string;
  author: string;
  publishedAt: string;
}

export interface CreateGithubIssueInput {
  title: string;
  body: string;
}

export interface CreateGithubReleaseInput {
  tagName: string;
  name: string;
  body: string;
}

export interface GithubCommentResult {
  id: string;
  body: string;
  url: string;
  author: string;
  createdAt: string;
}

export interface GithubReactionResult {
  id: string;
  reaction: string;
}

/** HTTP client for the GitHub REST API. */
@Injectable()
export class GithubClient {
  private async request<T>(
    token: string,
    path: string,
    init?: RequestInit,
  ): Promise<T> {
    const headers = new Headers(init?.headers);
    headers.set('Authorization', `Bearer ${token}`);
    if (!headers.has('Accept')) {
      headers.set('Accept', 'application/vnd.github+json');
    }
    if (!headers.has('User-Agent')) {
      headers.set('User-Agent', 'AREA-App');
    }
    if (!headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    const res = await thirdPartyFetch(`${GITHUB_API}${path}`, {
      ...init,
      headers,
    });

    if (!res.ok) {
      throw new Error(`GitHub API error ${res.status}: ${await res.text()}`);
    }

    return res.json() as Promise<T>;
  }

  async getIssues(
    token: string,
    owner: string,
    repo: string,
  ): Promise<GithubIssueItem[]> {
    const encodedOwner = encodeURIComponent(owner);
    const encodedRepo = encodeURIComponent(repo);
    const items = await this.request<any[]>(
      token,
      `/repos/${encodedOwner}/${encodedRepo}/issues?state=all&sort=created&direction=desc`,
    );

    return items
      .filter((item) => !item.pull_request)
      .map((issue) => ({
        id: String(issue.id),
        number: Number(issue.number),
        title: typeof issue.title === 'string' ? issue.title : '',
        body: typeof issue.body === 'string' ? issue.body : '',
        url: typeof issue.html_url === 'string' ? issue.html_url : '',
        author: typeof issue.user?.login === 'string' ? issue.user.login : '',
        createdAt: typeof issue.created_at === 'string' ? issue.created_at : '',
      }));
  }

  async getPullRequests(
    token: string,
    owner: string,
    repo: string,
  ): Promise<GithubIssueItem[]> {
    const encodedOwner = encodeURIComponent(owner);
    const encodedRepo = encodeURIComponent(repo);
    const pulls = await this.request<any[]>(
      token,
      `/repos/${encodedOwner}/${encodedRepo}/pulls?state=all&sort=created&direction=desc`,
    );

    return pulls.map((pr) => ({
      id: String(pr.id),
      number: Number(pr.number),
      title: typeof pr.title === 'string' ? pr.title : '',
      body: typeof pr.body === 'string' ? pr.body : '',
      url: typeof pr.html_url === 'string' ? pr.html_url : '',
      author: typeof pr.user?.login === 'string' ? pr.user.login : '',
      createdAt: typeof pr.created_at === 'string' ? pr.created_at : '',
    }));
  }

  async getReleases(
    token: string,
    owner: string,
    repo: string,
  ): Promise<GithubReleaseItem[]> {
    const encodedOwner = encodeURIComponent(owner);
    const encodedRepo = encodeURIComponent(repo);
    const releases = await this.request<any[]>(
      token,
      `/repos/${encodedOwner}/${encodedRepo}/releases`,
    );

    return releases
      .filter((release) => !release.draft)
      .map((release) => ({
        id: String(release.id),
        tagName: typeof release.tag_name === 'string' ? release.tag_name : '',
        name: typeof release.name === 'string' ? release.name : '',
        body: typeof release.body === 'string' ? release.body : '',
        url: typeof release.html_url === 'string' ? release.html_url : '',
        author:
          typeof release.author?.login === 'string' ? release.author.login : '',
        publishedAt:
          typeof release.published_at === 'string' ? release.published_at : '',
      }));
  }

  async createIssue(
    token: string,
    owner: string,
    repo: string,
    input: CreateGithubIssueInput,
  ): Promise<GithubIssueItem> {
    const encodedOwner = encodeURIComponent(owner);
    const encodedRepo = encodeURIComponent(repo);
    const issue = await this.request<any>(
      token,
      `/repos/${encodedOwner}/${encodedRepo}/issues`,
      {
        method: 'POST',
        body: JSON.stringify({
          title: input.title,
          body: input.body,
        }),
      },
    );

    return {
      id: String(issue.id),
      number: Number(issue.number),
      title: typeof issue.title === 'string' ? issue.title : '',
      body: typeof issue.body === 'string' ? issue.body : '',
      url: typeof issue.html_url === 'string' ? issue.html_url : '',
      author: typeof issue.user?.login === 'string' ? issue.user.login : '',
      createdAt: typeof issue.created_at === 'string' ? issue.created_at : '',
    };
  }

  async createComment(
    token: string,
    owner: string,
    repo: string,
    issueNumber: number,
    body: string,
  ): Promise<GithubCommentResult> {
    const encodedOwner = encodeURIComponent(owner);
    const encodedRepo = encodeURIComponent(repo);
    const comment = await this.request<any>(
      token,
      `/repos/${encodedOwner}/${encodedRepo}/issues/${issueNumber}/comments`,
      {
        method: 'POST',
        body: JSON.stringify({ body }),
      },
    );

    return {
      id: String(comment.id),
      body: typeof comment.body === 'string' ? comment.body : '',
      url: typeof comment.html_url === 'string' ? comment.html_url : '',
      author: typeof comment.user?.login === 'string' ? comment.user.login : '',
      createdAt:
        typeof comment.created_at === 'string' ? comment.created_at : '',
    };
  }

  async createRelease(
    token: string,
    owner: string,
    repo: string,
    input: CreateGithubReleaseInput,
  ): Promise<GithubReleaseItem> {
    const encodedOwner = encodeURIComponent(owner);
    const encodedRepo = encodeURIComponent(repo);
    const release = await this.request<any>(
      token,
      `/repos/${encodedOwner}/${encodedRepo}/releases`,
      {
        method: 'POST',
        body: JSON.stringify({
          tag_name: input.tagName,
          name: input.name,
          body: input.body,
          draft: false,
        }),
      },
    );

    return {
      id: String(release.id),
      tagName: typeof release.tag_name === 'string' ? release.tag_name : '',
      name: typeof release.name === 'string' ? release.name : '',
      body: typeof release.body === 'string' ? release.body : '',
      url: typeof release.html_url === 'string' ? release.html_url : '',
      author:
        typeof release.author?.login === 'string' ? release.author.login : '',
      publishedAt:
        typeof release.published_at === 'string' ? release.published_at : '',
    };
  }

  async addReaction(
    token: string,
    owner: string,
    repo: string,
    issueNumber: number,
    reaction: string,
  ): Promise<GithubReactionResult> {
    const encodedOwner = encodeURIComponent(owner);
    const encodedRepo = encodeURIComponent(repo);
    const created = await this.request<any>(
      token,
      `/repos/${encodedOwner}/${encodedRepo}/issues/${issueNumber}/reactions`,
      {
        method: 'POST',
        body: JSON.stringify({ content: reaction }),
      },
    );

    return {
      id: String(created.id),
      reaction:
        typeof created.content === 'string' ? created.content : reaction,
    };
  }
}
