import { api } from './client';
import type { components } from './schema';

export type CatalogueService = components['schemas']['AboutServiceDto'];
export type CatalogueOperation = components['schemas']['AboutNodeDto'];
export type CatalogueParam = components['schemas']['AboutParamDto'];

export async function fetchCatalogue(): Promise<CatalogueService[]> {
  const { data, response } = await api.GET('/about.json');

  if (!response.ok || !data) {
    throw new Error('catalogue');
  }
  return data.server.services;
}
