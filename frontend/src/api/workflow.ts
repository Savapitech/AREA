import { api } from './client';
import type { components } from './schema';

export type Workflow = Pick<
  components['schemas']['Workflow'],
  'id' | 'name' | 'enabled' | 'created_at' | 'updated_at'
>;

export async function fetchWorkflows(): Promise<Workflow[]> {
  const { data, error } = await api.GET('/workflows');

  if (error) {
    throw new Error('workflows');
  }
  return data;
}

export async function setWorkflowEnabled(
  id: string,
  enabled: boolean,
): Promise<boolean> {
  const options = { params: { path: { id } } };
  const { data, response } = enabled
    ? await api.PATCH('/workflows/{id}/enable', options)
    : await api.PATCH('/workflows/{id}/disable', options);

  if (!response.ok || !data) {
    throw new Error(response.status === 400 ? 'invalid' : 'unknown');
  }
  return data.enabled;
}

export async function deleteWorkflow(id: string): Promise<void> {
  const { error, response } = await api.DELETE('/workflows/{id}', {
    params: { path: { id } },
  });

  if (error || !response.ok) {
    throw new Error('delete');
  }
}

export type WorkflowGraph = components['schemas']['WorkflowGraphDto'];
export class SaveWorkflowError extends Error {
  messages: string[];
  locked: boolean;

  constructor(messages: string[], locked = false) {
    super('save');
    this.messages = messages;
    this.locked = locked;
  }
}

function serverMessages(body: unknown): string[] {
  if (typeof body !== 'object' || body === null || !('message' in body)) {
    return [];
  }
  const { message } = body;

  if (Array.isArray(message)) {
    return message.filter((m): m is string => typeof m === 'string');
  }
  if (typeof message === 'string') {
    return [message];
  }
  return [];
}

export async function createWorkflow(
  name: string,
  graph: WorkflowGraph,
): Promise<void> {
  const { error, response } = await api.POST('/workflows', {
    body: { name, graph },
  });

  if (!response.ok) {
    throw new SaveWorkflowError(serverMessages(error));
  }
}

export type StoredWorkflow = components['schemas']['Workflow'];

export async function fetchWorkflow(id: string): Promise<StoredWorkflow> {
  const { data, response } = await api.GET('/workflows/{id}', {
    params: { path: { id } },
  });

  if (!response.ok || !data)
    throw new Error(response.status === 404 ? 'notFound' : 'workflow');
  return data;
}

const LOCKED_MESSAGES = [
  'Disable the workflow before modifying its graph',
  'Cannot replace the graph of a workflow with execution history',
];

export async function updateWorkflow(
  id: string,
  name: string,
  graph: WorkflowGraph,
): Promise<void> {
  const { error, response } = await api.PATCH('/workflows/{id}', {
    params: { path: { id } },
    body: { name, graph },
  });

  if (!response.ok) {
    const messages = serverMessages(error);
    const locked = messages.some((message) =>
      LOCKED_MESSAGES.includes(message),
    );

    throw new SaveWorkflowError(messages, locked);
  }
}
