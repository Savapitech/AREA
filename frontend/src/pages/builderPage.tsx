import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useCallback } from 'react';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { canConnect } from '../components/builder/rules.ts';
import {
  addEdge,
  Background,
  Controls,
  Panel,
  ReactFlow,
  useEdgesState,
  useNodesState,
  type Connection,
  type Edge,
} from '@xyflow/react';
import {
  nodeTypes,
  type BuilderNode,
} from '../components/builder/nodesTypes.ts';
import '@xyflow/react/dist/style.css';

const NODE_GAP = 120;

export function BuilderPage() {
  const { t } = useTranslation();
  useDocumentTitle(t('builder.title'));
  const [nodes, setNodes, onNodesChange] = useNodesState<BuilderNode>([
    {
      id: crypto.randomUUID(),
      type: 'action',
      position: { x: 0, y: 0 },
      deletable: false,
      data: {},
    },
  ]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const hasCondition = nodes.some((node) => node.type === 'condition');

  function addNode(kind: 'condition' | 'reaction') {
    setNodes((current) => [
      ...current,
      {
        id: crypto.randomUUID(),
        type: kind,
        position: { x: 0, y: current.length * NODE_GAP },
        data: {},
      },
    ]);
  }

  const onConnect = useCallback(
    (connection: Connection) => {
      setEdges((current) => addEdge(connection, current));
    },
    [setEdges],
  );

  const isValidConnection = useCallback(
    (connection: Connection | Edge) => canConnect(connection, edges),
    [edges],
  );
  return (
    <div>
      <header className='page-header'>
        <div className='page-header_title'>
          <h1>{t('builder.title')}</h1>
          <p>
            <Link to='/workflows'>{t('builder.back')}</Link>
          </p>
        </div>
      </header>
      <div className='builder_canvas'>
        <ReactFlow
          isValidConnection={isValidConnection}
          nodeTypes={nodeTypes}
          onConnect={onConnect}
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
    </div>
  );
}
