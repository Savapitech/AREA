import type { BuilderNode } from './nodesTypes';

const NODE_INDEX = /graph\.nodes\.(\d+)/;

export function readServerErrors(
  messages: string[],
  nodes: BuilderNode[],
): { messages: string[]; nodeIds: Set<string> } {
  const nodeIds = new Set<string>();

  const readable = messages.map((message) => {
    let text = message;
    const match = NODE_INDEX.exec(text);

    if (match) {
      const node = nodes[Number(match[1])];

      if (node) {
        nodeIds.add(node.id);
        text = text.replace(match[0], node.data.name);
      }
    }
    for (const node of nodes) {
      if (text.includes(node.id)) {
        nodeIds.add(node.id);
        text = text.replaceAll(node.id, node.data.name);
      }
    }
    return text;
  });
  return { messages: readable, nodeIds };
}
