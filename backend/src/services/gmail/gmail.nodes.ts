import { Injectable } from '@nestjs/common';
import { checkParams, type NodeInput, type NodeOutput, type NodeType, type PollInput,
  type PolledEvent, } from '../../nodes/node-type';
import { OAuthConnectionService } from '../../oauth/oauth-connection.service';
import { GmailClient, type GmailMessage, type GmailMessagePart } from './gmail.client';
import { MAX_SEEN_EVENT_IDS } from '../../hooks/polling-state.service';
import { isEmail } from 'class-validator';

const MAIL_PARAMS = [
  {
    name: 'sender',
    type: 'string',
    required: false,
    description: 'Filter messages by sender.',
  },
  {
    name: 'subject',
    type: 'string',
    required: false,
    description: 'Filter messages by subject.',
  },
] as const;

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function isValidFilter(value: string): boolean {
  return !/["\\\r\n]/.test(value) && value.length <= 255;
}

/**
 * Retrieves a message header using a case-insensitive comparison.
 *
 * @param message - Gmail message metadata.
 * @param name - Header name.
 * @returns The header value, or an empty string.
 */
function getHeader(message: GmailMessage, name: string): string {
  return (
    message.payload?.headers?.find((header) =>
      header.name.toLowerCase() === name.toLowerCase(),)?.value ?? ''
  );
}


/**
 * Builds a Gmail search query from optional mail filters.
 *
 * @param config - Action configuration.
 * @returns The Gmail search query.
 */
function buildMailQuery(config: Record<string, unknown>): string {
  const sender = asString(config.sender).trim();
  const subject = asString(config.subject).trim();

  if (!isValidFilter(sender) || !isValidFilter(subject)) {
    throw new Error('Invalid Gmail search filter');
  }

  const filters = ['newer_than:1d'];

  if (sender) {
    filters.push(`from:"${sender}"`);
  }

  if (subject) {
    filters.push(`subject:"${subject}"`);
  }

  return filters.join(' ');
}

/**
 * Recursively extracts attachment file names from a MIME message part.
 *
 * @param part - Gmail message part.
 * @returns The attachment file names.
 */
function getJointNames(part?: GmailMessagePart): string[] {
  if (!part) {
    return [];
  }
  const names: string[] = [];
  if (part.filename) {
    names.push(part.filename);
  }
  for (const child of part.parts ?? []) {
    names.push(...getJointNames(child));
  }
  return names;
}

@Injectable()
export class GmailMailReceivedAction implements NodeType {
  readonly service = 'gmail';
  readonly operation = 'mail_received';
  readonly kind = 'action';
  readonly description =
    'Fires when a new email matching the filters is received.';
  readonly params = MAIL_PARAMS;
  readonly outputKeys = [
    'messageId',
    'threadId',
    'sender',
    'recipient',
    'subject',
    'date',
  ];

  constructor(
    private readonly gmailClient: GmailClient,
    private readonly oauthConnection: OAuthConnectionService,
  ) {}

  validate(config: Record<string, unknown>): string[] {
    const errors = checkParams(this.params, config);

    for (const name of ['sender', 'subject']) {
      const value = config[name];
      if (typeof value === 'string' && !isValidFilter(value)) {
        errors.push(`${name} contains an invalid search filter`);
      }
    }

    return errors;
  }

  async execute({ event }: NodeInput): Promise<NodeOutput> {
    return {
      messageId: asString(event?.messageId),
      threadId: asString(event?.threadId),
      sender: asString(event?.sender),
      recipient: asString(event?.recipient),
      subject: asString(event?.subject),
      date: asString(event?.date),
    };
  }

  async poll({ config, userId }: PollInput): Promise<PolledEvent[]> {
    const query = buildMailQuery(config);
    const token = await this.oauthConnection.getValidAccessToken(userId, 'gmail',);
    const messageIds = new Set<string>();
    const pageTokens = new Set<string>();
    let result = await this.gmailClient.listMsg(token, query);
    while (true) {
      for (const reference of result.messages ?? []) {
        messageIds.add(reference.id);
      }
      if (messageIds.size > MAX_SEEN_EVENT_IDS) {
        throw new Error('Gmail polling event limit exceeded');
      }
      const nextPageToken = result.nextPageToken;
      if (!nextPageToken) {
        break;
      }
      if (pageTokens.has(nextPageToken)) {
        throw new Error('Repeated Gmail pagination token');
      }
      pageTokens.add(nextPageToken);
      result = await this.gmailClient.listMsg(
        token,
        query,
        nextPageToken,
      );
    }
    const events: PolledEvent[] = [];
    for (const messageId of messageIds) {
      const message = await this.gmailClient.getMsg(token, messageId,);

      events.push({
        id: message.id,
        payload: {
          messageId: message.id,
          threadId: message.threadId,
          sender: getHeader(message, 'From'),
          recipient: getHeader(message, 'To'),
          subject: getHeader(message, 'Subject'),
          date: getHeader(message, 'Date'),
        },
      });
    }
    return events;
  }
}

@Injectable()
export class GmailMailWithAttachmentAction implements NodeType {
  readonly service = 'gmail';
  readonly operation = 'mail_with_attachment';
  readonly kind = 'action';
  readonly description =
    'Fires when a new email containing attachments is received.';
  readonly params = [];
  readonly outputKeys = [
    'messageId',
    'threadId',
    'sender',
    'subject',
    'fileNames',
    'attachmentCount',
  ];

  constructor(
    private readonly gmailClient: GmailClient,
    private readonly oauthConnection: OAuthConnectionService,
  ) {}

  validate(config: Record<string, unknown>): string[] {
    return checkParams(this.params, config);
  }

  async execute({ event }: NodeInput): Promise<NodeOutput> {
    const fileNames = Array.isArray(event?.fileNames)
      ? event.fileNames.filter((name): name is string => typeof name === 'string',) : [];

    return {
      messageId: asString(event?.messageId),
      threadId: asString(event?.threadId),
      sender: asString(event?.sender),
      subject: asString(event?.subject),
      fileNames,
      attachmentCount: fileNames.length,
    };
  }

  async poll({ userId }: PollInput): Promise<PolledEvent[]> {
    const token = await this.oauthConnection.getValidAccessToken(userId, 'gmail',);
    const result = await this.gmailClient.listMsg(token, 'newer_than:1d has:attachment',);
    const events: PolledEvent[] = [];
    for (const reference of result.messages ?? []) {
      const message = await this.gmailClient.getMsg(token, reference.id, 'full',);
      const fileNames = getJointNames(message.payload);
      if (fileNames.length === 0) {
        continue;
      }
      events.push({
        id: message.id,
        payload: {
          messageId: message.id,
          threadId: message.threadId,
          sender: getHeader(message, 'From'),
          subject: getHeader(message, 'Subject'),
          fileNames,
          attachmentCount: fileNames.length,
        },
      });
    }
    return events;
  }
}

@Injectable()
export class GmailSendMailReaction implements NodeType {
  readonly service = 'gmail';
  readonly operation = 'send_mail';
  readonly kind = 'reaction';
  readonly description = 'Sends an email through Gmail.';
  readonly params = [
    {
      name: 'recipient',
      type: 'string',
      required: true,
      description: 'Recipient email address.',
    },
    {
      name: 'subject',
      type: 'string',
      required: true,
      description: 'Email subject.',
    },
    {
      name: 'body',
      type: 'string',
      required: true,
      description: 'Plain-text email content.',
    },
  ] as const;
  readonly outputKeys = [
    'messageId',
    'threadId',
    'recipient',
    'subject',
  ];

  constructor(
    private readonly gmailClient: GmailClient,
    private readonly oauthConnection: OAuthConnectionService,
  ) {}

  validate(config: Record<string, unknown>): string[] {
    const errors = checkParams(this.params, config);

    const recipient = asString(config.recipient);
    const subject = asString(config.subject);
    const body = asString(config.body);

    if (
      recipient &&
      !recipient.includes('{{') &&
      (!isEmail(recipient.trim()) || /[\r\n]/.test(recipient))
    ) {
      errors.push('recipient must be a valid email address');
    }

    if (subject && (!subject.trim() || /[\r\n]/.test(subject))) {
      errors.push('subject must be a non-empty single line');
    }

    if (body && !body.trim()) {
      errors.push('body must not be blank');
    }

    return errors;
  }

  async execute({ config, userId }: NodeInput): Promise<NodeOutput> {
    const recipient = asString(config.recipient).trim();
    const subject = asString(config.subject);
    const body = asString(config.body);

    if (
      !isEmail(recipient) ||
      /[\r\n]/.test(asString(config.recipient))
    ) {
      throw new Error('Invalid Gmail recipient');
    }

    if (!subject.trim() || /[\r\n]/.test(subject)) {
      throw new Error('Invalid Gmail subject');
    }

    if (!body.trim()) {
      throw new Error('Gmail body is required');
    }

    const token = await this.oauthConnection.getValidAccessToken(
      userId,
      'gmail',
    );

    const message = await this.gmailClient.sendMsg(
      token,
      recipient,
      subject,
      body,
    );

    return {
      messageId: message.id,
      threadId: message.threadId,
      recipient,
      subject,
    };
  }
}

@Injectable()
export class GmailLabelOrArchiveReaction implements NodeType {
  readonly service = 'gmail';
  readonly operation = 'label_or_archive';
  readonly kind = 'reaction';
  readonly description = 'Adds a label to an email or archives it.';
  readonly params = [
    {
      name: 'messageId',
      type: 'string',
      required: true,
      description: 'Identifier of the Gmail message to modify.',
    },
    {
      name: 'mode',
      type: 'string',
      required: true,
      description: 'Operation to perform: label or archive.',
    },
    {
      name: 'labelName',
      type: 'string',
      required: false,
      description: 'Existing Gmail label name, required in label mode.',
    },
  ] as const;
  readonly outputKeys = [
    'messageId',
    'threadId',
    'mode',
    'labelName',
    'labelIds',
  ];

  constructor(
    private readonly gmailClient: GmailClient,
    private readonly oauthConnection: OAuthConnectionService,
  ) {}

  validate(config: Record<string, unknown>): string[] {
    const errors = checkParams(this.params, config);

    const messageId = asString(config.messageId);
    const mode = asString(config.mode);
    const labelName = asString(config.labelName);

    if (
      messageId &&
      !messageId.includes('{{') &&
      !/^[A-Za-z0-9_-]+$/.test(messageId)
    ) {
      errors.push('Invalid Gmail message identifier');
    }

    if (mode !== 'label' && mode !== 'archive') {
      errors.push('mode must be label or archive');
    }

    if (mode === 'label' && !labelName.trim()) {
      errors.push('labelName is required in label mode');
    }

    return errors;
  }

  async execute({ config, userId }: NodeInput): Promise<NodeOutput> {
    const messageId = asString(config.messageId);
    const mode = asString(config.mode);
    const labelName = asString(config.labelName).trim();

    if (!/^[A-Za-z0-9_-]+$/.test(messageId)) {
      throw new Error('Invalid Gmail message identifier');
    }

    if (mode !== 'label' && mode !== 'archive') {
      throw new Error('Invalid Gmail operation');
    }

    if (mode === 'label' && !labelName) {
      throw new Error('Gmail label name is required');
    }

    const token = await this.oauthConnection.getValidAccessToken(
      userId,
      'gmail',
    );

    const message =
      mode === 'archive'
        ? await this.gmailClient.modifyMsg(token, messageId, [], ['INBOX'],)
        : await this.gmailClient.labelMsg(token, messageId, labelName,);

    return {
      messageId: message.id,
      threadId: message.threadId,
      mode,
      labelName: mode === 'label' ? labelName : '',
      labelIds: message.labelIds ?? [],
    };
  }
}
