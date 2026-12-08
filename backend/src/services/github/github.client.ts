import { Injectable } from '@nestjs/common';

const GITHUB_API = 'https://api.github.com';
const REQUEST_TIMEOUT_MS = 10_000;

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

    const res = await fetch(`${GITHUB_API}${path}`, {
      ...init,
      headers,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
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
}
