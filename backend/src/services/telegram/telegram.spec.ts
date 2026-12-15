import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { NodesModule } from '../../nodes/nodes.module';
import { NodeRegistry } from '../../nodes/node-registry.service';
import {
  TelegramClient,
  UPDATES_WINDOW,
  type TelegramMessageItem,
} from './telegram.client';
import { TelegramModule } from './telegram.module';
import {
  TelegramMessageReceivedAction,
  TelegramSendMessageReaction,
} from './telegram.nodes';

const BOT_TOKEN = '123456:synthetic-telegram-token';
const CHAT_ID = '-1001234567890';

function requestUrl(input: string | URL | Request): string {
  if (typeof input === 'string') {
    return input;
  }
  if (input instanceof URL) {
    return input.toString();
  }
  return input.url;
}

function message(
  overrides: Partial<TelegramMessageItem> = {},
): TelegramMessageItem {
  return {
    id: '10',
    chatId: CHAT_ID,
    text: 'Deploy is ready',
    from: 'alice',
    fromBot: false,
    date: '2026-12-15T10:00:00.000Z',
    ...overrides,
  };
}

describe('TelegramClient', () => {
  let client: TelegramClient;
  let fetchSpy: jest.SpiedFunction<typeof fetch>;

  beforeEach(() => {
    client = new TelegramClient();
    fetchSpy = jest.spyOn(global, 'fetch');
  });

  afterEach(() => {
    fetchSpy.mockRestore();
  });

  it('reads the last updates without confirming them and maps the text messages', async () => {
    fetchSpy.mockResolvedValueOnce(
      Response.json({
        ok: true,
        result: [
          {
            update_id: 1,
            message: {
              message_id: 10,
              chat: { id: -1001234567890 },
              from: { id: 1, is_bot: false, username: 'alice' },
              date: 1797328800,
              text: 'Deploy is ready',
            },
          },
          {
            update_id: 2,
            message: {
              message_id: 11,
              chat: { id: 42 },
              from: { id: 2, is_bot: false, first_name: 'Bob' },
              date: 1797328860,
              caption: 'A photo',
            },
          },
          {
            update_id: 3,
            message: { message_id: 12, chat: { id: 42 }, date: 1797328900 },
          },
          { update_id: 4, edited_message: { message_id: 10 } },
        ],
      }),
    );

    const messages = await client.getRecentMessages(BOT_TOKEN);

    const [input, init] = fetchSpy.mock.calls[0];
    expect(requestUrl(input)).toBe(
      `https://api.telegram.org/bot${BOT_TOKEN}/getUpdates`,
    );
    expect(init?.method).toBe('POST');
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    expect(JSON.parse(init?.body as string)).toEqual({
      offset: -UPDATES_WINDOW,
      limit: UPDATES_WINDOW,
      timeout: 0,
      allowed_updates: ['message'],
    });
    expect(messages).toEqual([
      {
        id: '10',
        chatId: '-1001234567890',
        text: 'Deploy is ready',
        from: 'alice',
        fromBot: false,
        date: new Date(1797328800 * 1000).toISOString(),
      },
      {
        id: '11',
        chatId: '42',
        text: 'A photo',
        from: 'Bob',
        fromBot: false,
        date: new Date(1797328860 * 1000).toISOString(),
      },
    ]);
  });

  it('shares one read between the Actions of a poll', async () => {
    fetchSpy.mockImplementation(async () =>
      Response.json({ ok: true, result: [] }),
    );

    await Promise.all([
      client.getRecentMessages(BOT_TOKEN),
      client.getRecentMessages(BOT_TOKEN),
    ]);
    await client.getRecentMessages(BOT_TOKEN);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('reads again after a failed read', async () => {
    fetchSpy
      .mockResolvedValueOnce(
        Response.json(
          { ok: false, error_code: 502, description: 'Bad Gateway' },
          { status: 502 },
        ),
      )
      .mockResolvedValueOnce(Response.json({ ok: true, result: [] }));

    await expect(client.getRecentMessages(BOT_TOKEN)).rejects.toThrow(
      'Telegram API error 502: Bad Gateway',
    );
    await expect(client.getRecentMessages(BOT_TOKEN)).resolves.toEqual([]);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it.each([
    [401, 'Unauthorized', undefined, 'Telegram refused TELEGRAM_BOT_TOKEN'],
    [403, 'Forbidden: bot was blocked by the user', undefined, 'blocked'],
    [409, 'Conflict', undefined, 'webhook'],
    [429, 'Too Many Requests', 7, 'retry after 7 s'],
  ])(
    'explains a %i answer without the token',
    async (status, description, retryAfter, expected) => {
      fetchSpy.mockResolvedValueOnce(
        Response.json(
          {
            ok: false,
            error_code: status,
            description,
            parameters: retryAfter ? { retry_after: retryAfter } : undefined,
          },
          { status },
        ),
      );

      const error = await client
        .sendMessage(BOT_TOKEN, CHAT_ID, 'hello')
        .catch((e: Error) => e);

      expect(error).toBeInstanceOf(Error);
      expect((error as Error).message).toContain(expected);
      expect((error as Error).message).not.toContain(BOT_TOKEN);
    },
  );

  it('keeps the token out of the error when Telegram cannot be reached', async () => {
    fetchSpy.mockRejectedValueOnce(
      new TypeError(
        `fetch failed for https://api.telegram.org/bot${BOT_TOKEN}`,
      ),
    );

    const error = await client
      .getRecentMessages(BOT_TOKEN)
      .catch((e: Error) => e);

    expect((error as Error).message).toBe(
      'Telegram API unreachable (TypeError)',
    );
  });

  it('sends a plain text message', async () => {
    fetchSpy.mockResolvedValueOnce(
      Response.json({
        ok: true,
        result: {
          message_id: 77,
          chat: { id: -1001234567890 },
          date: 1797328800,
          text: '<b>not bold</b>',
        },
      }),
    );

    const sent = await client.sendMessage(
      BOT_TOKEN,
      CHAT_ID,
      '<b>not bold</b>',
    );

    const [input, init] = fetchSpy.mock.calls[0];
    expect(requestUrl(input)).toBe(
      `https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`,
    );
    expect(JSON.parse(init?.body as string)).toEqual({
      chat_id: CHAT_ID,
      text: '<b>not bold</b>',
    });
    expect(sent).toEqual({
      id: '77',
      chatId: CHAT_ID,
      text: '<b>not bold</b>',
      date: new Date(1797328800 * 1000).toISOString(),
    });
  });
});

describe('TelegramMessageReceivedAction', () => {
  const config = new ConfigService({ TELEGRAM_BOT_TOKEN: BOT_TOKEN });

  it('validates the chat ID and accepts an empty keyword', () => {
    const node = new TelegramMessageReceivedAction(
      {} as TelegramClient,
      config,
    );

    expect(node.validate({ chatId: CHAT_ID })).toEqual([]);
    expect(node.validate({ chatId: '42', keyword: 'deploy' })).toEqual([]);
    expect(node.validate({})).toEqual(['chatId is required']);
    expect(node.validate({ chatId: '../getMe' })).toEqual([
      'chatId must be a Telegram chat ID (a number)',
    ]);
    expect(node.validate({ chatId: '{{ trigger.chatId }}' })).toEqual([
      'chatId must be a Telegram chat ID (a number)',
    ]);
    expect(node.validate({ chatId: CHAT_ID, other: 1 })).toEqual([
      'other is not a parameter',
    ]);
  });

  it('keeps the messages of its chat, not sent by a bot, with the keyword', async () => {
    const getRecentMessages = jest
      .fn()
      .mockResolvedValue([
        message({ id: '10', text: 'Time to DEPLOY' }),
        message({ id: '11', text: 'Nothing here' }),
        message({ id: '12', text: 'deploy from a bot', fromBot: true }),
        message({ id: '13', text: 'deploy elsewhere', chatId: '42' }),
      ]);
    const node = new TelegramMessageReceivedAction(
      { getRecentMessages } as unknown as TelegramClient,
      config,
    );

    const events = await node.poll({
      config: { chatId: CHAT_ID, keyword: ' deploy ' },
      userId: 'user-1',
    });

    expect(getRecentMessages).toHaveBeenCalledWith(BOT_TOKEN);
    expect(events).toEqual([
      {
        id: `${CHAT_ID}:10`,
        payload: {
          id: '10',
          text: 'Time to DEPLOY',
          from: 'alice',
          chatId: CHAT_ID,
          date: '2026-12-15T10:00:00.000Z',
        },
      },
    ]);

    const all = await node.poll({
      config: { chatId: CHAT_ID },
      userId: 'user-1',
    });
    expect(all.map((event) => event.id)).toEqual([
      `${CHAT_ID}:10`,
      `${CHAT_ID}:11`,
    ]);
  });

  it('publishes exactly its declared keys', async () => {
    const node = new TelegramMessageReceivedAction(
      {} as TelegramClient,
      config,
    );

    const output = await node.execute({
      config: { chatId: CHAT_ID },
      event: { ...message(), fromBot: false },
      userId: 'user-1',
    });

    expect(Object.keys(output)).toEqual(node.outputKeys);
    expect(output.text).toBe('Deploy is ready');
  });

  it('fails the poll when TELEGRAM_BOT_TOKEN is missing', async () => {
    const node = new TelegramMessageReceivedAction(
      { getRecentMessages: jest.fn() } as unknown as TelegramClient,
      new ConfigService({}),
    );

    await expect(
      node.poll({ config: { chatId: CHAT_ID }, userId: 'user-1' }),
    ).rejects.toThrow('TELEGRAM_BOT_TOKEN is not configured');
  });
});

describe('TelegramSendMessageReaction', () => {
  const config = new ConfigService({ TELEGRAM_BOT_TOKEN: BOT_TOKEN });

  it('validates the chat ID and the text, key paths included', () => {
    const node = new TelegramSendMessageReaction({} as TelegramClient, config);

    expect(node.validate({ chatId: CHAT_ID, text: 'hello' })).toEqual([]);
    expect(
      node.validate({
        chatId: '{{ trigger.chatId }}',
        text: 'New issue: {{ trigger.title }}',
      }),
    ).toEqual([]);
    expect(node.validate({ chatId: 'abc', text: 'hello' })).toEqual([
      'chatId must be a Telegram chat ID (a number)',
    ]);
    expect(node.validate({ chatId: CHAT_ID, text: '   ' })).toEqual([
      'text must not be blank',
    ]);
    expect(node.validate({ chatId: CHAT_ID, text: 'x'.repeat(4097) })).toEqual([
      'text must be at most 4096 characters',
    ]);
  });

  it('sends the message and publishes its declared keys', async () => {
    const sendMessage = jest.fn().mockResolvedValue({
      id: '77',
      chatId: CHAT_ID,
      text: 'hello',
      date: '2026-12-15T10:00:00.000Z',
    });
    const node = new TelegramSendMessageReaction(
      { sendMessage } as unknown as TelegramClient,
      config,
    );

    const output = await node.execute({
      config: { chatId: ` ${CHAT_ID} `, text: 'hello' },
      userId: 'user-1',
    });

    expect(sendMessage).toHaveBeenCalledWith(BOT_TOKEN, CHAT_ID, 'hello');
    expect(Object.keys(output)).toEqual(node.outputKeys);
    expect(output.id).toBe('77');
  });

  it('refuses a substituted value that is not valid any more', async () => {
    const sendMessage = jest.fn();
    const node = new TelegramSendMessageReaction(
      { sendMessage } as unknown as TelegramClient,
      config,
    );

    await expect(
      node.execute({
        config: { chatId: 'not a chat', text: 'hello' },
        userId: 'user-1',
      }),
    ).rejects.toThrow('Invalid Telegram chat ID');
    await expect(
      node.execute({
        config: { chatId: CHAT_ID, text: 'x'.repeat(4097) },
        userId: 'user-1',
      }),
    ).rejects.toThrow('at most 4096 characters');
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('fails when TELEGRAM_BOT_TOKEN is missing', async () => {
    const node = new TelegramSendMessageReaction(
      { sendMessage: jest.fn() } as unknown as TelegramClient,
      new ConfigService({}),
    );

    await expect(
      node.execute({ config: { chatId: CHAT_ID, text: 'hi' }, userId: 'u' }),
    ).rejects.toThrow('TELEGRAM_BOT_TOKEN is not configured');
  });
});

describe('TelegramModule', () => {
  it('registers the Telegram Action and REAction', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          ignoreEnvVars: true,
        }),
        NodesModule,
        TelegramModule,
      ],
    }).compile();
    await moduleRef.init();

    const registry = moduleRef.get(NodeRegistry);
    expect(registry.get('telegram', 'message_received')?.kind).toBe('action');
    expect(registry.get('telegram', 'send_message')?.kind).toBe('reaction');

    await moduleRef.close();
  });
});
