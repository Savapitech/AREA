import { useTranslation } from 'react-i18next';
import {
  Background,
  Controls,
  Panel,
  ReactFlow,
  useEdgesState,
  useNodesState,
  type Edge,
  type Node,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

type NodeKind = 'action' | 'condition' | 'reaction';
type BuilderNode = Node<{ label: string; kind: NodeKind }>;
const NODE_GAP = 120;

export function BuilderPage() {
  const { t } = useTranslation();
  useDocumentTitle(t('builder.title'));
  const [nodes, setNodes, onNodesChange] = useNodesState<BuilderNode>([
    {
      id: crypto.randomUUID(),
      type: 'input',
      position: { x: 0, y: 0 },
      deletable: false,
      data: { label: t('builder.trigger'), kind: 'action' },
    },
  ]);
  const [edges, , onEdgesChange] = useEdgesState<Edge>([]);
  const hasCondition = nodes.some((node) => node.data.kind === 'condition');

  function addNode(kind: 'condition' | 'reaction') {
    setNodes((current) => [
      ...current,
      {
        id: crypto.randomUUID(),
        type: kind === 'reaction' ? 'output' : 'default',
        position: { x: 0, y: current.length * NODE_GAP },
        data: { label: t(`builder.${kind}`), kind },
      },
    ]);
  }

  return (
    <div className='builder_canvas'>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        fitView
        aria-label={t('builder.canvasLabel')}
      >
        <Panel position='top-left' className='builder_toolbar'>
          <button
            type='button'
            className='btn btn-ghost'
            onClick={() => addNode('reaction')}
          >
            <span aria-hidden='true'>+ </span>
            {t('builder.addReaction')}
          </button>
          <button
            type='button'
            className='btn btn-ghost'
            disabled={hasCondition}
            onClick={() => addNode('condition')}
          >
            <span aria-hidden='true'>+ </span>
            {t('builder.addCondition')}
          </button>
        </Panel>
        <Background />
        <Controls />
      </ReactFlow>
    </div>
  );
}
