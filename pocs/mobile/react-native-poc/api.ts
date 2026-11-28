export class Api {
  token: string | null = null;

  constructor(private readonly baseUrl: string) {}

  private async call(method: string, path: string, body?: object) {
    const response = await fetch(this.baseUrl + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (response.status >= 400) throw new Error(`HTTP ${response.status}: ${await response.text()}`);
    return response.json();
  }

  async register(email: string, password: string) {
    await this.call('POST', '/auth/register', { email, password });
  }

  async login(email: string, password: string) {
    this.token = (await this.call('POST', '/auth/login', { email, password })).access_token;
  }

  async me(): Promise<string> {
    return (await this.call('GET', '/auth/me')).email;
  }

  async events(): Promise<string[]> {
    const events: Record<string, string>[] = await this.call('GET', '/hooks/events');
    return events.map((e) => `${e.source} ${e.externalId}`);
  }
}
