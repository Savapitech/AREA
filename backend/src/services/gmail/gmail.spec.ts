import { OAuthConnectionService } from '../../oauth/oauth-connection.service';
import { GmailClient } from './gmail.client';
import { GmailMailReceivedAction, GmailMailWithAttachmentAction,
  GmailSendMailReaction, GmailLabelOrArchiveReaction } from './gmail.nodes';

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

  it('retrieves a message with its MIME structure', async () => {
    const message = {
      id: 'message123',
      threadId: 'thread123',
      payload: {
        parts: [
          { filename: 'invoice.pdf' },
          { filename: 'report.xlsx' },
        ],
      },
    };

    fetchSpy.mockResolvedValueOnce(Response.json(message));

    const result = await client.getMsg(
      'gmail-token',
      'message123',
      'full',
    );

    const [input] = fetchSpy.mock.calls[0];
    const url = new URL(input instanceof Request ? input.url : input);

    expect(url.searchParams.get('format')).toBe('full');
    expect(url.searchParams.has('metadataHeaders')).toBe(false);
    expect(result).toEqual(message);
  });

  it('sends a MIME email through the Gmail API', async () => {
    fetchSpy
      .mockResolvedValueOnce(
        Response.json({
          emailAddress: 'sender@example.com',
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          id: 'message123',
          threadId: 'thread123',
        }),
      );

    const result = await client.sendMsg(
      'gmail-token',
      'recipient@example.com',
      'Hello AREA',
      'This is a test email.',
    );

    expect(fetchSpy).toHaveBeenCalledTimes(2);

    const [input, init] = fetchSpy.mock.calls[1];
    const url = new URL(input instanceof Request ? input.url : input);
    const headers = new Headers(init?.headers);

    expect(url.pathname).toBe(
      '/gmail/v1/users/me/messages/send',
    );
    expect(init?.method).toBe('POST');
    expect(headers.get('Authorization')).toBe('Bearer gmail-token');

    const payload = JSON.parse(init?.body as string) as {
      raw: string;
    };

    const message = Buffer.from(
      payload.raw,
      'base64url',
    ).toString('utf8');

    expect(message).toContain('From: sender@example.com');
    expect(message).toContain('To: recipient@example.com');
    expect(message).toContain('Subject: Hello AREA');
    expect(message).toContain('This is a test email.');

    expect(result).toEqual({
      id: 'message123',
      threadId: 'thread123',
    });
  });

  it('does not send an email when profile retrieval fails', async () => {
    fetchSpy.mockResolvedValueOnce(
      new Response(null, { status: 401 }),
    );

    await expect(
      client.sendMsg(
        'gmail-token',
        'recipient@example.com',
        'Hello',
        'Test email',
      ),
    ).rejects.toThrow('Gmail API error 401');

    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('propagates Gmail send errors', async () => {
    fetchSpy
      .mockResolvedValueOnce(
        Response.json({
          emailAddress: 'sender@example.com',
        }),
      )
      .mockResolvedValueOnce(
        new Response(null, { status: 403 }),
      );

    await expect(
      client.sendMsg(
        'gmail-token',
        'recipient@example.com',
        'Hello',
        'Test email',
      ),
    ).rejects.toThrow('Gmail API error 403');
  });

  it('lists Gmail labels', async () => {
    const labels = [
      {
        id: 'Label_123',
        name: 'Invoices',
        type: 'user',
      },
    ];

    fetchSpy.mockResolvedValueOnce(Response.json({ labels }));

    expect(await client.listLabels(TOKEN)).toEqual(labels);
  });

  it('archives a Gmail message by removing the INBOX label', async () => {
    fetchSpy.mockResolvedValueOnce(
      Response.json({
        id: 'message123',
        threadId: 'thread123',
        labelIds: [],
      }),
    );

    await client.modifyMsg(TOKEN, 'message123', [], ['INBOX']);

    const [input, init] = fetchSpy.mock.calls[0];
    const url = new URL(input instanceof Request ? input.url : input);

    expect(url.pathname).toBe(
      '/gmail/v1/users/me/messages/message123/modify',
    );
    expect(init?.method).toBe('POST');
    expect(JSON.parse(init?.body as string)).toEqual({
      addLabelIds: [],
      removeLabelIds: ['INBOX'],
    });
  });

  it('adds an existing user-defined label by name', async () => {
    fetchSpy
      .mockResolvedValueOnce(
        Response.json({
          labels: [
            {
              id: 'Label_123',
              name: 'Invoices',
              type: 'user',
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          id: 'message123',
          threadId: 'thread123',
          labelIds: ['Label_123'],
        }),
      );

    await client.labelMsg(TOKEN, 'message123', 'Invoices');

    const [, init] = fetchSpy.mock.calls[1];

    expect(JSON.parse(init?.body as string)).toEqual({
      addLabelIds: ['Label_123'],
      removeLabelIds: [],
    });
  });

  it('rejects unknown label names', async () => {
    fetchSpy.mockResolvedValueOnce(
      Response.json({ labels: [] }),
    );

    await expect(
      client.labelMsg(TOKEN, 'message123', 'Unknown'),
    ).rejects.toThrow('Gmail label not found');

    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('rejects invalid message identifiers during modification', async () => {
    await expect(
      client.modifyMsg(TOKEN, '../messages', [], ['INBOX']),
    ).rejects.toThrow('Invalid Gmail message identifier');

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('propagates Gmail message modification errors', async () => {
    fetchSpy.mockResolvedValueOnce(
      new Response(null, { status: 403 }),
    );

    await expect(
      client.modifyMsg(TOKEN, 'message123', [], ['INBOX']),
    ).rejects.toThrow('Gmail API error 403');
  });

});

const USER_ID = 'user-123';
const TOKEN = 'gmail-token';

describe('GmailMailReceivedAction', () => {
  let action: GmailMailReceivedAction;

  const gmailClient = {
    listMsg: jest.fn(),
    getMsg: jest.fn(),
  };

  const oauthConnection = {
    getValidAccessToken: jest.fn(),
  };

  beforeEach(() => {
    jest.resetAllMocks();

    oauthConnection.getValidAccessToken.mockResolvedValue(TOKEN);

    gmailClient.listMsg.mockResolvedValue({
      messages: [
        {
          id: 'message123',
          threadId: 'thread123',
        },
      ],
    });

    gmailClient.getMsg.mockResolvedValue({
      id: 'message123',
      threadId: 'thread123',
      payload: {
        headers: [
          { name: 'From', value: 'alice@example.com' },
          { name: 'To', value: 'bob@example.com' },
          { name: 'Subject', value: 'Invoice' },
          { name: 'Date', value: 'Wed, 16 Dec 2026 10:00:00 GMT' },
        ],
      },
    });

    action = new GmailMailReceivedAction(
      gmailClient as unknown as GmailClient,
      oauthConnection as unknown as OAuthConnectionService,
    );
  });

  it('accepts an empty configuration', () => {
    expect(action.validate({})).toEqual([]);
  });

  it('accepts valid sender and subject filters', () => {
    expect(
      action.validate({
        sender: 'alice@example.com',
        subject: 'Invoice',
      }),
    ).toEqual([]);
  });

  it('rejects invalid parameter types', () => {
    expect(action.validate({ sender: 123 })).not.toEqual([]);
  });

  it('rejects unknown parameters', () => {
    expect(action.validate({ unknown: 'value' })).not.toEqual([]);
  });

  it('rejects unsafe search filters', () => {
    expect(
      action.validate({
        subject: 'Invoice" OR "secret',
      }),
    ).not.toEqual([]);
  });

  it('retrieves a valid Gmail access token for the user', async () => {
    await action.poll({
      config: {},
      userId: USER_ID,
    });

    expect(
      oauthConnection.getValidAccessToken,
    ).toHaveBeenCalledWith(USER_ID, 'gmail');
  });

  it('polls messages without additional filters', async () => {
    await action.poll({
      config: {},
      userId: USER_ID,
    });

    expect(gmailClient.listMsg).toHaveBeenCalledWith(
      TOKEN,
      'newer_than:1d',
    );
  });

  it('filters messages by sender', async () => {
    await action.poll({
      config: {
        sender: 'alice@example.com',
      },
      userId: USER_ID,
    });

    expect(gmailClient.listMsg).toHaveBeenCalledWith(
      TOKEN,
      'newer_than:1d from:"alice@example.com"',
    );
  });

  it('filters messages by subject', async () => {
    await action.poll({
      config: {
        subject: 'Invoice',
      },
      userId: USER_ID,
    });

    expect(gmailClient.listMsg).toHaveBeenCalledWith(
      TOKEN,
      'newer_than:1d subject:"Invoice"',
    );
  });

  it('combines sender and subject filters', async () => {
    await action.poll({
      config: {
        sender: 'alice@example.com',
        subject: 'Invoice',
      },
      userId: USER_ID,
    });

    expect(gmailClient.listMsg).toHaveBeenCalledWith(
      TOKEN,
      'newer_than:1d from:"alice@example.com" subject:"Invoice"',
    );
  });

  it('returns a polled event containing message metadata', async () => {
    const events = await action.poll({
      config: {},
      userId: USER_ID,
    });

    expect(gmailClient.getMsg).toHaveBeenCalledWith(
      TOKEN,
      'message123',
    );

    expect(events).toEqual([
      {
        id: 'message123',
        payload: {
          messageId: 'message123',
          threadId: 'thread123',
          sender: 'alice@example.com',
          recipient: 'bob@example.com',
          subject: 'Invoice',
          date: 'Wed, 16 Dec 2026 10:00:00 GMT',
        },
      },
    ]);
  });

  it('returns no events when no messages are found', async () => {
    gmailClient.listMsg.mockResolvedValue({});

    const events = await action.poll({
      config: {},
      userId: USER_ID,
    });

    expect(events).toEqual([]);
    expect(gmailClient.getMsg).not.toHaveBeenCalled();
  });

  it('handles missing message headers', async () => {
    gmailClient.getMsg.mockResolvedValue({
      id: 'message123',
      threadId: 'thread123',
    });

    const events = await action.poll({
      config: {},
      userId: USER_ID,
    });

    expect(events[0].payload).toEqual({
      messageId: 'message123',
      threadId: 'thread123',
      sender: '',
      recipient: '',
      subject: '',
      date: '',
    });
  });

  it('publishes the declared output keys during execution', async () => {
    const event = {
      messageId: 'message123',
      threadId: 'thread123',
      sender: 'alice@example.com',
      recipient: 'bob@example.com',
      subject: 'Invoice',
      date: 'Wed, 16 Dec 2026 10:00:00 GMT',
    };

    const result = await action.execute({
      config: {},
      userId: USER_ID,
      event,
    });

    expect(result).toEqual(event);
    expect(Object.keys(result)).toEqual(action.outputKeys);
  });

  it('propagates OAuth connection errors', async () => {
    oauthConnection.getValidAccessToken.mockRejectedValue(
      new Error('Gmail connection required'),
    );

    await expect(
      action.poll({
        config: {},
        userId: USER_ID,
      }),
    ).rejects.toThrow('Gmail connection required');

    expect(gmailClient.listMsg).not.toHaveBeenCalled();
  });

  it('propagates Gmail API errors', async () => {
    gmailClient.listMsg.mockRejectedValue(
      new Error('Gmail API error 403'),
    );

    await expect(
      action.poll({
        config: {},
        userId: USER_ID,
      }),
    ).rejects.toThrow('Gmail API error 403');
  });
  it('retrieves messages from multiple pages', async () => {
    gmailClient.listMsg
      .mockResolvedValueOnce({
        messages: [{ id: 'message1', threadId: 'thread1' }],
        nextPageToken: 'page2',
      })
      .mockResolvedValueOnce({
        messages: [{ id: 'message2', threadId: 'thread2' }],
      });

    gmailClient.getMsg
      .mockResolvedValueOnce({
        id: 'message1',
        threadId: 'thread1',
      })
      .mockResolvedValueOnce({
        id: 'message2',
        threadId: 'thread2',
      });

    const events = await action.poll({
      config: {},
      userId: USER_ID,
    });

    expect(gmailClient.listMsg).toHaveBeenCalledTimes(2);

    expect(gmailClient.listMsg).toHaveBeenNthCalledWith(
      2,
      TOKEN,
      'newer_than:1d',
      'page2',
    );

    expect(events.map((event) => event.id)).toEqual([
      'message1',
      'message2',
    ]);
  });

  it('ignores duplicate message identifiers across pages', async () => {
    gmailClient.listMsg
      .mockResolvedValueOnce({
        messages: [{ id: 'message123', threadId: 'thread123' }],
        nextPageToken: 'page2',
      })
      .mockResolvedValueOnce({
        messages: [{ id: 'message123', threadId: 'thread123' }],
      });

    const events = await action.poll({
      config: {},
      userId: USER_ID,
    });

    expect(events).toHaveLength(1);
    expect(gmailClient.getMsg).toHaveBeenCalledTimes(1);
  });

  it('rejects repeated pagination tokens', async () => {
    gmailClient.listMsg.mockResolvedValue({
      messages: [],
      nextPageToken: 'repeated-page',
    });

    await expect(
      action.poll({
        config: {},
        userId: USER_ID,
      }),
    ).rejects.toThrow('Repeated Gmail pagination token');
  });

  it('rejects batches exceeding the polling event limit', async () => {
    gmailClient.listMsg.mockResolvedValue({
      messages: Array.from({ length: 1001 }, (_, index) => ({
        id: `message${index}`,
        threadId: `thread${index}`,
      })),
    });

    await expect(
      action.poll({
        config: {},
        userId: USER_ID,
      }),
    ).rejects.toThrow('Gmail polling event limit exceeded');

    expect(gmailClient.getMsg).not.toHaveBeenCalled();
  });
});

describe('GmailMailWithAttachmentAction', () => {
  let action: GmailMailWithAttachmentAction;

  const gmailClient = {
    listMsg: jest.fn(),
    getMsg: jest.fn(),
  };

  const oauthConnection = {
    getValidAccessToken: jest.fn(),
  };

  beforeEach(() => {
    jest.resetAllMocks();

    oauthConnection.getValidAccessToken.mockResolvedValue(TOKEN);

    gmailClient.listMsg.mockResolvedValue({
      messages: [
        {
          id: 'message123',
          threadId: 'thread123',
        },
      ],
    });

    gmailClient.getMsg.mockResolvedValue({
      id: 'message123',
      threadId: 'thread123',
      payload: {
        headers: [
          { name: 'From', value: 'alice@example.com' },
          { name: 'Subject', value: 'Documents' },
        ],
        parts: [
          { filename: 'invoice.pdf' },
          { filename: 'report.xlsx' },
        ],
      },
    });

    action = new GmailMailWithAttachmentAction(
      gmailClient as unknown as GmailClient,
      oauthConnection as unknown as OAuthConnectionService,
    );
  });

  it('accepts an empty configuration', () => {
    expect(action.validate({})).toEqual([]);
  });

  it('rejects unknown parameters', () => {
    expect(action.validate({ unknown: 'value' })).not.toEqual([]);
  });

  it('retrieves a valid Gmail access token for the user', async () => {
    await action.poll({
      config: {},
      userId: USER_ID,
    });

    expect(
      oauthConnection.getValidAccessToken,
    ).toHaveBeenCalledWith(USER_ID, 'gmail');
  });

  it('searches for messages containing attachments', async () => {
    await action.poll({
      config: {},
      userId: USER_ID,
    });

    expect(gmailClient.listMsg).toHaveBeenCalledWith(
      TOKEN,
      'newer_than:1d has:attachment',
    );
  });

  it('retrieves messages using the full format', async () => {
    await action.poll({
      config: {},
      userId: USER_ID,
    });

    expect(gmailClient.getMsg).toHaveBeenCalledWith(
      TOKEN,
      'message123',
      'full',
    );
  });

  it('publishes attachment file names and message metadata', async () => {
    const events = await action.poll({
      config: {},
      userId: USER_ID,
    });

    expect(events).toEqual([
      {
        id: 'message123',
        payload: {
          messageId: 'message123',
          threadId: 'thread123',
          sender: 'alice@example.com',
          subject: 'Documents',
          fileNames: ['invoice.pdf', 'report.xlsx'],
          attachmentCount: 2,
        },
      },
    ]);
  });

  it('extracts file names from nested MIME parts', async () => {
    gmailClient.getMsg.mockResolvedValue({
      id: 'message123',
      threadId: 'thread123',
      payload: {
        parts: [
          {
            filename: '',
          },
          {
            parts: [
              { filename: 'invoice.pdf' },
              {
                parts: [
                  { filename: 'image.png' },
                  { filename: 'report.xlsx' },
                ],
              },
            ],
          },
        ],
      },
    });

    const events = await action.poll({
      config: {},
      userId: USER_ID,
    });

    expect(events[0].payload.fileNames).toEqual([
      'invoice.pdf',
      'image.png',
      'report.xlsx',
    ]);

    expect(events[0].payload.attachmentCount).toBe(3);
  });

  it('ignores messages without attachment file names', async () => {
    gmailClient.getMsg.mockResolvedValue({
      id: 'message123',
      threadId: 'thread123',
      payload: {
        parts: [
          { filename: '' },
          {},
        ],
      },
    });

    const events = await action.poll({
      config: {},
      userId: USER_ID,
    });

    expect(events).toEqual([]);
  });

  it('returns no events when no messages are found', async () => {
    gmailClient.listMsg.mockResolvedValue({});

    const events = await action.poll({
      config: {},
      userId: USER_ID,
    });

    expect(events).toEqual([]);
    expect(gmailClient.getMsg).not.toHaveBeenCalled();
  });

  it('publishes all declared output keys during execution', async () => {
    const event = {
      messageId: 'message123',
      threadId: 'thread123',
      sender: 'alice@example.com',
      subject: 'Documents',
      fileNames: ['invoice.pdf', 'report.xlsx'],
      attachmentCount: 2,
    };

    const result = await action.execute({
      config: {},
      userId: USER_ID,
      event,
    });

    expect(result).toEqual(event);
    expect(Object.keys(result)).toEqual(action.outputKeys);
  });

  it('ignores invalid file names during execution', async () => {
    const result = await action.execute({
      config: {},
      userId: USER_ID,
      event: {
        fileNames: ['invoice.pdf', 123, null],
        attachmentCount: 3,
      },
    });

    expect(result.fileNames).toEqual(['invoice.pdf']);
    expect(result.attachmentCount).toBe(1);
  });

  it('propagates OAuth connection errors', async () => {
    oauthConnection.getValidAccessToken.mockRejectedValue(
      new Error('Gmail connection required'),
    );

    await expect(
      action.poll({
        config: {},
        userId: USER_ID,
      }),
    ).rejects.toThrow('Gmail connection required');

    expect(gmailClient.listMsg).not.toHaveBeenCalled();
  });

  it('propagates Gmail API errors', async () => {
    gmailClient.getMsg.mockRejectedValue(
      new Error('Gmail API error 403'),
    );

    await expect(
      action.poll({
        config: {},
        userId: USER_ID,
      }),
    ).rejects.toThrow('Gmail API error 403');
  });
});

describe('GmailSendMailReaction', () => {
  let reaction: GmailSendMailReaction;

  const gmailClient = {
    sendMsg: jest.fn(),
  };

  const oauthConnection = {
    getValidAccessToken: jest.fn(),
  };

  const validConfig = {
    recipient: 'recipient@example.com',
    subject: 'Hello AREA',
    body: 'This is a test email.',
  };

  beforeEach(() => {
    jest.resetAllMocks();

    oauthConnection.getValidAccessToken.mockResolvedValue(TOKEN);

    gmailClient.sendMsg.mockResolvedValue({
      id: 'message123',
      threadId: 'thread123',
    });

    reaction = new GmailSendMailReaction(
      gmailClient as unknown as GmailClient,
      oauthConnection as unknown as OAuthConnectionService,
    );
  });

  it('accepts a valid configuration', () => {
    expect(reaction.validate(validConfig)).toEqual([]);
  });

  it('rejects missing required parameters', () => {
    expect(reaction.validate({})).not.toEqual([]);
  });

  it('rejects an invalid recipient', () => {
    expect(
      reaction.validate({
        ...validConfig,
        recipient: 'invalid-email',
      }),
    ).not.toEqual([]);
  });

  it('accepts a key path as recipient', () => {
    expect(
      reaction.validate({
        ...validConfig,
        recipient: '{{ trigger.recipient }}',
      }),
    ).toEqual([]);
  });

  it('rejects recipient header injection', () => {
    expect(
      reaction.validate({
        ...validConfig,
        recipient: 'recipient@example.com\r\nBcc: other@example.com',
      }),
    ).not.toEqual([]);
  });

  it('rejects subject header injection', () => {
    expect(
      reaction.validate({
        ...validConfig,
        subject: 'Hello\r\nBcc: other@example.com',
      }),
    ).not.toEqual([]);
  });

  it('rejects a blank subject', () => {
    expect(
      reaction.validate({
        ...validConfig,
        subject: '   ',
      }),
    ).not.toEqual([]);
  });

  it('rejects a blank body', () => {
    expect(
      reaction.validate({
        ...validConfig,
        body: '   ',
      }),
    ).not.toEqual([]);
  });

  it('accepts a multiline body', () => {
    expect(
      reaction.validate({
        ...validConfig,
        body: 'First line\nSecond line',
      }),
    ).toEqual([]);
  });

  it('retrieves a valid Gmail access token for the user', async () => {
    await reaction.execute({
      config: validConfig,
      userId: USER_ID,
    });

    expect(
      oauthConnection.getValidAccessToken,
    ).toHaveBeenCalledWith(USER_ID, 'gmail');
  });

  it('sends an email using the resolved configuration', async () => {
    await reaction.execute({
      config: validConfig,
      userId: USER_ID,
    });

    expect(gmailClient.sendMsg).toHaveBeenCalledWith(
      TOKEN,
      validConfig.recipient,
      validConfig.subject,
      validConfig.body,
    );
  });

  it('publishes the sent message metadata', async () => {
    const result = await reaction.execute({
      config: validConfig,
      userId: USER_ID,
    });

    expect(result).toEqual({
      messageId: 'message123',
      threadId: 'thread123',
      recipient: validConfig.recipient,
      subject: validConfig.subject,
    });

    expect(Object.keys(result)).toEqual(reaction.outputKeys);
  });

  it('rejects an invalid resolved recipient during execution', async () => {
    await expect(
      reaction.execute({
        config: {
          ...validConfig,
          recipient: 'invalid-email',
        },
        userId: USER_ID,
      }),
    ).rejects.toThrow('Invalid Gmail recipient');

    expect(gmailClient.sendMsg).not.toHaveBeenCalled();
    expect(oauthConnection.getValidAccessToken).not.toHaveBeenCalled();
  });

  it('rejects an invalid resolved subject during execution', async () => {
    await expect(
      reaction.execute({
        config: {
          ...validConfig,
          subject: 'Hello\r\nBcc: other@example.com',
        },
        userId: USER_ID,
      }),
    ).rejects.toThrow('Invalid Gmail subject');

    expect(gmailClient.sendMsg).not.toHaveBeenCalled();
  });

  it('rejects an empty body during execution', async () => {
    await expect(
      reaction.execute({
        config: {
          ...validConfig,
          body: '',
        },
        userId: USER_ID,
      }),
    ).rejects.toThrow('Gmail body is required');

    expect(gmailClient.sendMsg).not.toHaveBeenCalled();
  });

  it('propagates OAuth connection errors', async () => {
    oauthConnection.getValidAccessToken.mockRejectedValue(
      new Error('Gmail connection required'),
    );

    await expect(
      reaction.execute({
        config: validConfig,
        userId: USER_ID,
      }),
    ).rejects.toThrow('Gmail connection required');

    expect(gmailClient.sendMsg).not.toHaveBeenCalled();
  });

  it('propagates Gmail API errors', async () => {
    gmailClient.sendMsg.mockRejectedValue(
      new Error('Gmail API error 403'),
    );

    await expect(
      reaction.execute({
        config: validConfig,
        userId: USER_ID,
      }),
    ).rejects.toThrow('Gmail API error 403');
  });
});

describe('GmailLabelOrArchiveReaction', () => {
  let reaction: GmailLabelOrArchiveReaction;

  const gmailClient = {
    modifyMsg: jest.fn(),
    labelMsg: jest.fn(),
  };

  const oauthConnection = {
    getValidAccessToken: jest.fn(),
  };

  const archiveConfig = {
    messageId: 'message123',
    mode: 'archive',
  };

  const labelConfig = {
    messageId: 'message123',
    mode: 'label',
    labelName: 'Invoices',
  };

  beforeEach(() => {
    jest.resetAllMocks();

    oauthConnection.getValidAccessToken.mockResolvedValue(TOKEN);

    gmailClient.modifyMsg.mockResolvedValue({
      id: 'message123',
      threadId: 'thread123',
      labelIds: [],
    });

    gmailClient.labelMsg.mockResolvedValue({
      id: 'message123',
      threadId: 'thread123',
      labelIds: ['INBOX', 'Label_123'],
    });

    reaction = new GmailLabelOrArchiveReaction(
      gmailClient as unknown as GmailClient,
      oauthConnection as unknown as OAuthConnectionService,
    );
  });

  it('accepts a valid archive configuration', () => {
    expect(reaction.validate(archiveConfig)).toEqual([]);
  });

  it('accepts a valid label configuration', () => {
    expect(reaction.validate(labelConfig)).toEqual([]);
  });

  it('accepts a key path as message identifier', () => {
    expect(
      reaction.validate({
        ...archiveConfig,
        messageId: '{{ trigger.messageId }}',
      }),
    ).toEqual([]);
  });

  it('rejects missing required parameters', () => {
    expect(reaction.validate({})).not.toEqual([]);
  });

  it('rejects an unsupported operation', () => {
    expect(
      reaction.validate({
        ...archiveConfig,
        mode: 'delete',
      }),
    ).not.toEqual([]);
  });

  it('rejects a missing label name in label mode', () => {
    expect(
      reaction.validate({
        messageId: 'message123',
        mode: 'label',
      }),
    ).not.toEqual([]);
  });

  it('rejects an invalid message identifier', () => {
    expect(
      reaction.validate({
        ...archiveConfig,
        messageId: '../messages',
      }),
    ).not.toEqual([]);
  });

  it('retrieves a valid Gmail access token for the user', async () => {
    await reaction.execute({
      config: archiveConfig,
      userId: USER_ID,
    });

    expect(
      oauthConnection.getValidAccessToken,
    ).toHaveBeenCalledWith(USER_ID, 'gmail');
  });

  it('archives the requested message', async () => {
    const result = await reaction.execute({
      config: archiveConfig,
      userId: USER_ID,
    });

    expect(gmailClient.modifyMsg).toHaveBeenCalledWith(
      TOKEN,
      'message123',
      [],
      ['INBOX'],
    );

    expect(gmailClient.labelMsg).not.toHaveBeenCalled();

    expect(result).toEqual({
      messageId: 'message123',
      threadId: 'thread123',
      mode: 'archive',
      labelName: '',
      labelIds: [],
    });
  });

  it('adds the requested label to the message', async () => {
    const result = await reaction.execute({
      config: labelConfig,
      userId: USER_ID,
    });

    expect(gmailClient.labelMsg).toHaveBeenCalledWith(
      TOKEN,
      'message123',
      'Invoices',
    );

    expect(gmailClient.modifyMsg).not.toHaveBeenCalled();

    expect(result).toEqual({
      messageId: 'message123',
      threadId: 'thread123',
      mode: 'label',
      labelName: 'Invoices',
      labelIds: ['INBOX', 'Label_123'],
    });

    expect(Object.keys(result)).toEqual(reaction.outputKeys);
  });

  it('rejects an invalid resolved message identifier', async () => {
    await expect(
      reaction.execute({
        config: {
          ...archiveConfig,
          messageId: '../messages',
        },
        userId: USER_ID,
      }),
    ).rejects.toThrow('Invalid Gmail message identifier');

    expect(oauthConnection.getValidAccessToken).not.toHaveBeenCalled();
    expect(gmailClient.modifyMsg).not.toHaveBeenCalled();
  });

  it('rejects an invalid operation during execution', async () => {
    await expect(
      reaction.execute({
        config: {
          ...archiveConfig,
          mode: 'delete',
        },
        userId: USER_ID,
      }),
    ).rejects.toThrow('Invalid Gmail operation');
  });

  it('rejects a blank resolved label name', async () => {
    await expect(
      reaction.execute({
        config: {
          ...labelConfig,
          labelName: '   ',
        },
        userId: USER_ID,
      }),
    ).rejects.toThrow('Gmail label name is required');
  });

  it('propagates OAuth connection errors', async () => {
    oauthConnection.getValidAccessToken.mockRejectedValue(
      new Error('Gmail connection required'),
    );

    await expect(
      reaction.execute({
        config: archiveConfig,
        userId: USER_ID,
      }),
    ).rejects.toThrow('Gmail connection required');

    expect(gmailClient.modifyMsg).not.toHaveBeenCalled();
  });

  it('propagates Gmail API errors', async () => {
    gmailClient.modifyMsg.mockRejectedValue(
      new Error('Gmail API error 403'),
    );

    await expect(
      reaction.execute({
        config: archiveConfig,
        userId: USER_ID,
      }),
    ).rejects.toThrow('Gmail API error 403');
  });
});
