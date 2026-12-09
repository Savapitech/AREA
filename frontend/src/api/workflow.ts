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
  const { data, error, response } = enabled
    ? await api.PATCH('/workflows/{id}/enable', options)
    : await api.PATCH('/workflows/{id}/disable', options);

  if (error || !data) {
    throw new Error(response?.status === 400 ? 'invalid' : 'unknown');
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
