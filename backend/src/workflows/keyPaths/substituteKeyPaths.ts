import { validateModuleKeys } from '@nestjs/common/utils/validate-module-keys.util.js';
import type { NodeOutput } from '../../nodes/node-type';

const REFERENCE = /\{\{([\s\S]*?)\}\}/g;
const PATH = /^\s*([a-z][a-z0-9_]*)\.([A-Za-z_][A-Za-z0-9_]*)\s*$/;
const WHOLE = /^\{\{([\s\S]*?)\}\}$/;

function lookUp(
  expression: string,
  outputs: Record<string, NodeOutput>,
): unknown {
  let match = PATH.exec(expression);

  if (!match) {
    return undefined;
  }
  const nodeName = match[1];
  const nodeKey = match[2];

  return outputs[nodeName]?.[nodeKey];
}

function toText(value: unknown): string {
  switch (typeof value) {
    case 'string':
      return value;
    case 'object':
      return JSON.stringify(value);
    default:
      return String(value);
  }
}

function substituteString(
  text: string,
  outputs: Record<string, NodeOutput>,
  missing: Set<string>,
): string {
  return text.replace(REFERENCE, (match, expression) => {
    const value = lookUp(expression, outputs);
    if (value === undefined || value === null) {
      missing.add(expression.trim());
      return match;
    }
    return toText(value);
  });
}

function substituteValue(
  value: unknown,
  outputs: Record<string, NodeOutput>,
  missing: Set<string>,
): unknown {
  if (typeof value === 'string') {
    const whole = WHOLE.exec(value);

    if (whole) {
      const found = lookUp(whole[1], outputs);
      if (found !== undefined && found !== null) {
        return found;
      }
    }
    return substituteString(value, outputs, missing);
  }
  if (Array.isArray(value)) {
    return value.map((item) => substituteValue(item, outputs, missing));
  }

  if (typeof value === 'object' && value) {
    const result: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      result[key] = substituteValue(item, outputs, missing);
    }
    return result;
  }
  return value;
}

export function substituteKeyPath(
  config: Record<string, unknown>,
  outputs: Record<string, NodeOutput>,
): Record<string, unknown> {
  const missing = new Set<string>();
  const result = substituteValue(config, outputs, missing) as Record<
    string,
    unknown
  >;
  if (missing.size > 0) {
    throw new MissingKeyPathValueError([...missing]);
  }
  return result;
}

export class MissingKeyPathValueError extends Error {
  constructor(readonly paths: string[]) {
    super(`No value for key path(s): ${paths.join(', ')}`);
    this.name = 'MissingKeyPathValueError';
  }
}
