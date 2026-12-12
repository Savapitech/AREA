import { expect, test } from 'vitest';
import type { BuilderNode } from './nodesTypes';
import { readServerErrors } from './serverErrors';
import { toGraph } from './toGraph';
import { fromGraph } from './fromGraph';
import type { StoredWorkflow } from '../../api/workflow';

const nodes: BuilderNode[] = [
  {
    id: 'id-1',
    type: 'action',
    position: { x: 0, y: 0 },
    data: {
      name: 'trigger',
      service: 'github',
      operation: 'issue_opened',
      config: { repository: 'area' },
    },
  },
  {
    id: 'id-2',
    type: 'condition',
    position: { x: 0, y: 100 },
    data: { name: 'condition_1', service: null, operation: null, config: {} },
  },
];

test('toGraph builds the graph the API expects', () => {
  const graph = toGraph(nodes, [
    { id: 'e1', source: 'id-1', target: 'id-2' },
    { id: 'e2', source: 'id-2', target: 'id-3', sourceHandle: 'false' },
  ]);

  expect(graph.nodes[0]).toEqual({
    id: 'id-1',
    name: 'trigger',
    type: 'action',
    service: 'github',
    operation: 'issue_opened',
    config: { repository: 'area' },
    position: 0,
  });
  expect(graph.edges).toEqual([
    { sourceNodeId: 'id-1', targetNodeId: 'id-2', branch: null },
    { sourceNodeId: 'id-2', targetNodeId: 'id-3', branch: 'false' },
  ]);
});

test('readServerErrors names the nodes in error', () => {
  const { messages, nodeIds } = readServerErrors(
    ['graph.nodes.1.service should not be empty', 'node id-1 is not linked'],
    nodes,
  );

  expect(messages).toEqual([
    'condition_1.service should not be empty',
    'node trigger is not linked',
  ]);
  expect(nodeIds).toEqual(new Set(['id-1', 'id-2']));
});

test('fromGraph gives back what toGraph sent', () => {
  const graph = toGraph(nodes, [{ id: 'e1', source: 'id-1', target: 'id-2' }]);
  const stored = {
    nodes: graph.nodes.map((node) => ({
      ...node,
      position: node.position ?? 0,
    })),
    edges: graph.edges.map((edge, index) => ({ ...edge, id: `e${index}` })),
  } as unknown as Pick<StoredWorkflow, 'nodes' | 'edges'>;

  const loaded = fromGraph(stored);

  expect(toGraph(loaded.nodes, loaded.edges)).toEqual(graph);
});
