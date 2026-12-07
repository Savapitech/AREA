import { Injectable } from '@nestjs/common';
import type { NodeType } from './node-type';

const NAME = /^[a-z][a-z0-9_]*$/;
const KEY = /^[A-Za-z_][A-Za-z0-9_]*$/;
const KINDS = ['action', 'condition', 'reaction'];

/**
 * Every node type of the server, by service and operation. Service modules
 * register their node types when the backend start.
 */
@Injectable()
export class NodeRegistry {
  private readonly types = new Map<string, NodeType>();

  /** Adds a node type. Throws on a wrong declaration, so the server does not start. */
  register(type: NodeType): void {
    const id = `${type.service}.${type.operation}`;

    if (!NAME.test(type.service) || !NAME.test(type.operation))
      throw new Error(`${id}: service and operation must be snake_case`);

    if (!KINDS.includes(type.kind))
      throw new Error(`${id}: unknown kind ${type.kind}`);

    if (this.types.has(id))
      throw new Error(`${id}: registered twice`);

    for (const key of type.outputKeys)
      if (!KEY.test(key)) throw new Error(`${id}: invalid output key ${key}`);

    if (new Set(type.outputKeys).size !== type.outputKeys.length)
      throw new Error(`${id}: duplicated output key`);

    const names = type.params.map((p) => p.name);

    if (new Set(names).size !== names.length)
      throw new Error(`${id}: duplicated parameter`);

    this.types.set(id, type);
  }

  get(service: string, operation: string): NodeType | undefined {
    return this.types.get(`${service}.${operation}`);
  }

  /** All node types, sorted by service then operation. */
  all(): NodeType[] {
    return [...this.types.values()].sort(
      (a, b) =>
        a.service.localeCompare(b.service) ||
        a.operation.localeCompare(b.operation),
    );
  }
}
