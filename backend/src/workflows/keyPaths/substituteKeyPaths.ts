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
export function substituteKeyPath(
  config: Record<string, unknown>,
  outputs: Record<string, NodeOutput>,
): Record<string, unknown> {
  return config;
}

console.log(lookUp(' trigger.title ', { trigger: { title: 'Fix login bug' } }));
