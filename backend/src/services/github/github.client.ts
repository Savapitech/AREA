import { Injectable } from '@nestjs/common';

const GITHUB_API = 'https://api.github.com';

/** Create github client class to fetch the data from github*/
@Injectable()
export class GithubClient {
  private async request<T>(
    token: string,
    path: string,
    init?: RequestInit,
  ): Promise<T> {
    const res = await fetch(`${GITHUB_API}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'AREA-App',
        'Content-Type': 'application/json',
        ...init?.headers,
      },
    });

    if (!res.ok) {
      throw new Error(`GitHub API error ${res.status}: ${await res.text()}`);
    }

    return res.json() as Promise<T>;
  }

  async getOpenIssues(token: string, owner: string, repo: string)
  {
    const items = await this.request<any[]>
    (
        token,
        `/repos/${owner}/${repo}/issues?state=open&sort=created&direction=desc`,
    );

    const issues = items.filter((item) => !item.pull_request);

    return issues.map((issue) => ({
        id: String(issue.id),
        number: issue.number,
        title: issue.title,
        body: issue.body ?? '',
        url: issue.html_url,
        author: issue.user?.login ?? '',
    }));
  }

  async getOpenPullRequests(token: string, owner: string, repo: string) {
    const pulls = await this.request<any[]>(
      token,
      `/repos/${owner}/${repo}/pulls?state=open&sort=created&direction=desc`,
    );

    return pulls.map((pr) => ({
      id: String(pr.id),
      number: pr.number,
      title: pr.title,
      body: pr.body ?? '',
      url: pr.html_url,
      author: pr.user?.login ?? '',
    }));
  }

  async getReleases(token: string, owner: string, repo: string) {
    const releases = await this.request<any[]>(
      token,
      `/repos/${owner}/${repo}/releases`,
    );

    return releases.map((release) => ({
      id: String(release.id),
      tagName: release.tag_name,
      name: release.name ?? '',
      body: release.body ?? '',
      url: release.html_url,
      author: release.author?.login ?? '',
    }));
  }
}

