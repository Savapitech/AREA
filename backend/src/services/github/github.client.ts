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
}

