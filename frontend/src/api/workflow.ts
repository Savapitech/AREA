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
