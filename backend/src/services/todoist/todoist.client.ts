import { Injectable } from '@nestjs/common';
import { thirdPartyFetch } from '../../common/third-party-fetch';

const TODOIST_API = 'https://api.todoist.com/api/v1';
const TASKS_PER_PAGE = 200;

export interface TodoistTaskItem {
  id: string;
  content: string;
  description: string;
  labels: string[];
  addedAt: string;
  completedAt: string;
  url: string;
}

interface TodoistApiTask {
  id?: unknown;
  content?: unknown;
  description?: unknown;
  labels?: unknown;
  added_at?: unknown;
  completed_at?: unknown;
}

/** Thrown when Todoist refuses the token: it is expired, revoked or invalid. */
export class TodoistUnauthorizedError extends Error {
  constructor() {
    super('Todoist refused the access token');
    this.name = 'TodoistUnauthorizedError';
  }
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function toTask(task: TodoistApiTask): TodoistTaskItem {
  const id = String(task.id);

  return {
    id,
    content: asString(task.content),
    description: asString(task.description),
    labels: Array.isArray(task.labels)
      ? task.labels.filter(
          (label): label is string => typeof label === 'string',
        )
      : [],
    addedAt: asString(task.added_at),
    completedAt: asString(task.completed_at),
    url: `https://app.todoist.com/app/task/${encodeURIComponent(id)}`,
  };
}

/** A date the way Todoist reads it: UTC, without milliseconds. */
function toTodoistDate(date: Date): string {
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

/** What Todoist answered when a call failed: its message if it sent one. */
async function errorMessage(response: Response): Promise<string> {
  const text = await response.text();

  try {
    const body = JSON.parse(text) as { error?: unknown };

    if (typeof body.error === 'string') {
      return `Todoist API error ${response.status} (${body.error})`;
    }
  } catch {}
  return `Todoist API error ${response.status}`;
}

/** HTTP client for the Todoist REST API. */
@Injectable()
export class TodoistClient {
  private async request<T>(
    token: string,
    path: string,
    init?: RequestInit,
  ): Promise<T> {
    const headers = new Headers(init?.headers);
    headers.set('Authorization', `Bearer ${token}`);
    if (!headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    const res = await thirdPartyFetch(`${TODOIST_API}${path}`, {
      ...init,
      headers,
    });

    if (res.status === 401) {
      throw new TodoistUnauthorizedError();
    }
    if (!res.ok) {
      throw new Error(await errorMessage(res));
    }

    const text = await res.text();
    return (text === '' ? undefined : JSON.parse(text)) as T;
  }

  /** The active tasks that have a label, up to one page of Todoist. */
  async getTasksWithLabel(
    token: string,
    label: string,
  ): Promise<TodoistTaskItem[]> {
    const query = new URLSearchParams({
      label,
      limit: String(TASKS_PER_PAGE),
    });
    const result = await this.request<{ results?: TodoistApiTask[] }>(
      token,
      `/tasks?${query.toString()}`,
    );

    return (result.results ?? []).map(toTask);
  }

  /** The tasks completed between two dates, up to one page of Todoist. */
  async getCompletedTasks(
    token: string,
    since: Date,
    until: Date,
  ): Promise<TodoistTaskItem[]> {
    const query = new URLSearchParams({
      since: toTodoistDate(since),
      until: toTodoistDate(until),
      limit: String(TASKS_PER_PAGE),
    });
    const result = await this.request<{ items?: TodoistApiTask[] }>(
      token,
      `/tasks/completed/by_completion_date?${query.toString()}`,
    );

    return (result.items ?? []).map(toTask);
  }

  /** Creates a task in the Inbox of the user, and returns it. */
  async createTask(
    token: string,
    content: string,
    description = '',
  ): Promise<TodoistTaskItem> {
    const task = await this.request<TodoistApiTask>(token, '/tasks', {
      method: 'POST',
      body: JSON.stringify(
        description === '' ? { content } : { content, description },
      ),
    });

    return toTask(task);
  }

  /** Completes a task. A recurring task goes to its next occurrence. */
  async closeTask(token: string, taskId: string): Promise<void> {
    await this.request<undefined>(
      token,
      `/tasks/${encodeURIComponent(taskId)}/close`,
      { method: 'POST' },
    );
  }
}
