import { Injectable } from '@nestjs/common';
import {
  checkParams,
  type NodeInput,
  type NodeOutput,
  type NodeType,
  type ParamSpec,
  type PollInput,
  type PolledEvent,
} from '../../nodes/node-type';
import { OAuthConnectionService } from '../../oauth/oauth-connection.service';
import { TodoistClient, type TodoistTaskItem } from './todoist.client';

/** The tasks completed during this time are read at each poll. */
const COMPLETED_WINDOW_MS = 24 * 60 * 60 * 1000;
const MAX_LABEL_LENGTH = 100;

const LABEL_PARAMS = [
  {
    name: 'label',
    type: 'string',
    required: true,
    description: 'Name of the label the tasks must have.',
  },
] as const;

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** A label as users write it, with or without the @ of Todoist. */
function cleanLabel(value: unknown): string {
  return asString(value).trim().replace(/^@/, '').trim();
}

function validateLabelConfig(
  params: readonly ParamSpec[],
  config: Record<string, unknown>,
): string[] {
  const errors = checkParams(params, config);
  const { label } = config;

  if (typeof label === 'string' && label !== '') {
    const name = cleanLabel(label);

    if (name === '') {
      errors.push('label must not be blank');
    } else if (name.length > MAX_LABEL_LENGTH) {
      errors.push(`label must be at most ${MAX_LABEL_LENGTH} characters`);
    }
  }
  return errors;
}

/** What the next nodes can read about a task, the labels written in a text. */
function taskPayload(task: TodoistTaskItem): Record<string, unknown> {
  return {
    id: task.id,
    content: task.content,
    description: task.description,
    labels: task.labels.join(', '),
    url: task.url,
  };
}

/** Fires when a task with a given label appears in Todoist. */
@Injectable()
export class TodoistTaskCreatedAction implements NodeType {
  readonly service = 'todoist';
  readonly operation = 'task_created';
  readonly kind = 'action';
  readonly description =
    'Fires when a task with a given label is created in Todoist.';
  readonly params = LABEL_PARAMS;
  readonly outputKeys = [
    'id',
    'content',
    'description',
    'labels',
    'url',
    'addedAt',
  ];

  constructor(
    private readonly todoistClient: TodoistClient,
    private readonly oauthConnection: OAuthConnectionService,
  ) {}

  validate(config: Record<string, unknown>): string[] {
    return validateLabelConfig(this.params, config);
  }

  async execute({ event }: NodeInput): Promise<NodeOutput> {
    return {
      id: asString(event?.id),
      content: asString(event?.content),
      description: asString(event?.description),
      labels: asString(event?.labels),
      url: asString(event?.url),
      addedAt: asString(event?.addedAt),
    };
  }

  async poll({ config, userId }: PollInput): Promise<PolledEvent[]> {
    const label = cleanLabel(config.label);

    if (label === '') {
      throw new Error('Invalid Todoist label');
    }

    const token = await this.oauthConnection.getValidAccessToken(
      userId,
      'todoist',
    );
    const tasks = await this.todoistClient.getTasksWithLabel(token, label);

    return tasks.map((task) => ({
      id: task.id,
      payload: { ...taskPayload(task), addedAt: task.addedAt },
    }));
  }
}

/** Fires when a task is completed in Todoist. */
@Injectable()
export class TodoistTaskCompletedAction implements NodeType {
  readonly service = 'todoist';
  readonly operation = 'task_completed';
  readonly kind = 'action';
  readonly description = 'Fires when a task is completed in Todoist.';
  readonly params = [] as const;
  readonly outputKeys = [
    'id',
    'content',
    'description',
    'labels',
    'url',
    'completedAt',
  ];

  constructor(
    private readonly todoistClient: TodoistClient,
    private readonly oauthConnection: OAuthConnectionService,
  ) {}

  validate(config: Record<string, unknown>): string[] {
    return checkParams(this.params, config);
  }

  async execute({ event }: NodeInput): Promise<NodeOutput> {
    return {
      id: asString(event?.id),
      content: asString(event?.content),
      description: asString(event?.description),
      labels: asString(event?.labels),
      url: asString(event?.url),
      completedAt: asString(event?.completedAt),
    };
  }

  async poll({ userId }: PollInput): Promise<PolledEvent[]> {
    const token = await this.oauthConnection.getValidAccessToken(
      userId,
      'todoist',
    );
    const until = new Date();
    const since = new Date(until.getTime() - COMPLETED_WINDOW_MS);
    const tasks = await this.todoistClient.getCompletedTasks(
      token,
      since,
      until,
    );
    return tasks.map((task) => ({
      id: `${task.id}:${task.completedAt}`,
      payload: { ...taskPayload(task), completedAt: task.completedAt },
    }));
  }
}
