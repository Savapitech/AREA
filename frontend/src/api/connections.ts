import { api } from './client';
import type { components } from './schema';

export type ServiceConnection = components['schemas']['ServiceConnectionDto'];

export async function fetchConnections(): Promise<ServiceConnection[]> {
  const { data, response } = await api.GET('/oauth/connections');

  if (!response.ok || !data) {
    throw new Error('connections');
  }
  return data;
}

export async function startConnection(service: string): Promise<string> {
  const { data, response } = await api.GET('/oauth/{service}/connect', {
    params: { path: { service } },
    credentials: 'include',
  });

  if (!response.ok || !data) {
    throw new Error('connect');
  }
  return data.authorizationUrl;
}

export async function disconnectService(service: string): Promise<void> {
  const { response } = await api.DELETE('/oauth/{service}', {
    params: { path: { service } },
  });

  if (!response.ok) {
    throw new Error('disconnect');
  }
}
