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
import {
  TodoistClient,
  TodoistUnauthorizedError,
  type TodoistTaskItem,
} from './todoist.client';
import { OAuthReconnectRequiredException } from '../../oauth/exceptions/oauth-reconnect-required.exception';

/** The tasks completed during this time are read at each poll. */
const COMPLETED_WINDOW_MS = 24 * 60 * 60 * 1000;
const MAX_LABEL_LENGTH = 100;
/** What Todoist gives as the ID of a task: letters and digits. */
const TASK_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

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

/**
 * Runs a call with the Todoist token of the user. When Todoist refuses the
 * token, the user must connect Todoist again: the connection is marked so, and
 * the next calls stop before reaching Todoist.
 */
async function withTodoistToken<T>(
  oauth: OAuthConnectionService,
  userId: string,
  call: (token: string) => Promise<T>,
): Promise<T> {
  const token = await oauth.getValidAccessToken(userId, 'todoist');

  try {
    return await call(token);
  } catch (error) {
    if (error instanceof TodoistUnauthorizedError) {
      await oauth.markReconnectRequired(userId, 'todoist');
      throw new OAuthReconnectRequiredException();
    }
    throw error;
  }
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

    return withTodoistToken(this.oauthConnection, userId, async (token) => {
      const tasks = await this.todoistClient.getTasksWithLabel(token, label);

      return tasks.map((task) => ({
        id: task.id,
        payload: { ...taskPayload(task), addedAt: task.addedAt },
      }));
    });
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
    const until = new Date();
    const since = new Date(until.getTime() - COMPLETED_WINDOW_MS);
    return withTodoistToken(this.oauthConnection, userId, async (token) => {
      const tasks = await this.todoistClient.getCompletedTasks(
        token,
        since,
        until,
      );

      return tasks.map((task) => ({
        id: `${task.id}:${task.completedAt}`,
        payload: { ...taskPayload(task), completedAt: task.completedAt },
      }));
    });
  }
}

const CREATE_TASK_PARAMS = [
  {
    name: 'content',
    type: 'string',
    required: true,
    description: 'Title of the new task.',
  },
  {
    name: 'description',
    type: 'string',
    required: false,
    description: 'Description of the new task.',
  },
] as const;

const COMPLETE_TASK_PARAMS = [
  {
    name: 'taskId',
    type: 'string',
    required: true,
    description: 'ID of the task to complete.',
  },
] as const;

/** Creates a task in the Inbox of the user in Todoist. */
@Injectable()
export class TodoistCreateTaskReaction implements NodeType {
  readonly service = 'todoist';
  readonly operation = 'create_task';
  readonly kind = 'reaction';
  readonly description = 'Creates a task in Todoist.';
  readonly params = CREATE_TASK_PARAMS;
  readonly outputKeys = ['id', 'content', 'url'];

  constructor(
    private readonly todoistClient: TodoistClient,
    private readonly oauthConnection: OAuthConnectionService,
  ) {}

  validate(config: Record<string, unknown>): string[] {
    const errors = checkParams(this.params, config);
    const { content } = config;

    if (
      typeof content === 'string' &&
      content.trim() === '' &&
      content !== ''
    ) {
      errors.push('content must not be blank');
    }
    return errors;
  }

  async execute({ config, userId }: NodeInput): Promise<NodeOutput> {
    const content = asString(config.content);

    if (content.trim() === '') {
      throw new Error('content must not be blank');
    }

    const token = await this.oauthConnection.getValidAccessToken(
      userId,
      'todoist',
    );
    const task = await withTodoistToken(this.oauthConnection, userId, (token) =>
      this.todoistClient.createTask(
        token,
        content,
        asString(config.description),
      ),
    );

    return { id: task.id, content: task.content, url: task.url };
  }
}

/** Completes a task in Todoist. */
@Injectable()
export class TodoistCompleteTaskReaction implements NodeType {
  readonly service = 'todoist';
  readonly operation = 'complete_task';
  readonly kind = 'reaction';
  readonly description = 'Completes a task in Todoist.';
  readonly params = COMPLETE_TASK_PARAMS;
  readonly outputKeys = ['id'];

  constructor(
    private readonly todoistClient: TodoistClient,
    private readonly oauthConnection: OAuthConnectionService,
  ) {}

  validate(config: Record<string, unknown>): string[] {
    const errors = checkParams(this.params, config);
    const { taskId } = config;

    if (
      typeof taskId === 'string' &&
      taskId !== '' &&
      !taskId.includes('{{') &&
      !TASK_ID_PATTERN.test(taskId)
    ) {
      errors.push('taskId must be a Todoist task ID');
    }
    return errors;
  }

  async execute({ config, userId }: NodeInput): Promise<NodeOutput> {
    const taskId = asString(config.taskId);

    if (!TASK_ID_PATTERN.test(taskId)) {
      throw new Error('Invalid Todoist task ID');
    }

    const token = await this.oauthConnection.getValidAccessToken(
      userId,
      'todoist',
    );

    await withTodoistToken(this.oauthConnection, userId, (token) =>
      this.todoistClient.closeTask(token, taskId),
    );

    return { id: taskId };
  }
}
