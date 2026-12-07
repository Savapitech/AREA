import type { AboutDto, AboutNodeDto, AboutServiceDto } from './about.dto';
import type { NodeType } from './node-type';

export const ABOUT_VERSION = 1;

const LIST = {
  action: 'actions',
  reaction: 'reactions',
  condition: 'conditions',
} as const;

export function buildAbout(
  types: readonly NodeType[],
  host: string,
  now: Date,
): AboutDto {
  const services = new Map<string, AboutServiceDto>();
  for (const type of types) {
    let service = services.get(type.service);
    if (!service) {
      service = {
        name: type.service,
        actions: [],
        reactions: [],
        conditions: [],
      };
      services.set(type.service, service);
    }
    const node: AboutNodeDto = {
      name: type.operation,
      description: type.description,
      params: type.params.map((p) => ({ ...p })),
      outputKeys: [...type.outputKeys],
    };
    service[LIST[type.kind]].push(node);
  }
  return {
    version: ABOUT_VERSION,
    client: { host },
    server: {
      current_time: Math.floor(now.getTime() / 1000),
      services: [...services.values()],
    },
  };
}
