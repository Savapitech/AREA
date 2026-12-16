import { GmailClient } from './gmail.client';

describe('GmailClient', () => {
  let client: GmailClient;
  let fetchSpy: jest.SpiedFunction<typeof fetch>;

  beforeEach(() => {
    client = new GmailClient();
    fetchSpy = jest.spyOn(global, 'fetch');
  });

  afterEach(() => {
    fetchSpy.mockRestore();
  });

  it('lists inbox messages with a sender filter', async () => {
    const messages = {
      messages: [
        {
          id: 'message123',
          threadId: 'thread123',
        },
      ],
      nextPageToken: 'next-page',
    };

    fetchSpy.mockResolvedValueOnce(Response.json(messages));

    const result = await client.listMsg(
      'gmail-token',
      'from:alice@example.com',
    );

    const [input, init] = fetchSpy.mock.calls[0];
    const url = new URL(input instanceof Request ? input.url : input);
    const headers = new Headers(init?.headers);

    expect(url.pathname).toBe('/gmail/v1/users/me/messages');
    expect(url.searchParams.get('labelIds')).toBe('INBOX');
    expect(url.searchParams.get('maxResults')).toBe('50');
    expect(url.searchParams.get('q')).toBe('from:alice@example.com');
    expect(headers.get('Authorization')).toBe('Bearer gmail-token');
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    expect(result).toEqual(messages);
  });

  it('supports pagination', async () => {
    fetchSpy.mockResolvedValueOnce(Response.json({}));

    await client.listMsg('gmail-token', '', 'next-page');

    const [input] = fetchSpy.mock.calls[0];
    const url = new URL(input instanceof Request ? input.url : input);

    expect(url.searchParams.get('pageToken')).toBe('next-page');
  });

  it('retrieves message metadata', async () => {
    const message = {
      id: 'message123',
      threadId: 'thread123',
      payload: {
        headers: [
          { name: 'From', value: 'alice@example.com' },
          { name: 'Subject', value: 'Hello AREA' },
        ],
      },
    };

    fetchSpy.mockResolvedValueOnce(Response.json(message));

    const result = await client.getMsg(
      'gmail-token',
      'message123',
    );

    const [input] = fetchSpy.mock.calls[0];
    const url = new URL(input instanceof Request ? input.url : input);

    expect(url.pathname).toBe(
      '/gmail/v1/users/me/messages/message123',
    );
    expect(url.searchParams.get('format')).toBe('metadata');
    expect(url.searchParams.getAll('metadataHeaders')).toContain(
      'Subject',
    );
    expect(result).toEqual(message);
  });

  it('rejects invalid message identifiers', async () => {
    await expect(
      client.getMsg('gmail-token', '../messages'),
    ).rejects.toThrow('Invalid Gmail message identifier');

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('handles Gmail API errors without exposing response contents', async () => {
    fetchSpy.mockResolvedValueOnce(
      new Response('Sensitive response content', { status: 403 }),
    );

    await expect(
      client.listMsg('gmail-token'),
    ).rejects.toThrow('Gmail API error 403');
  });
});
