import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useCallback, useEffect, useState } from 'react';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { canConnect } from '../components/builder/rules.ts';
import { fetchCatalogue, type CatalogueService } from '../api/catalogue';
import { NodePanel } from '../components/builder/nodesPanel';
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
  emptyNodeData,
  nodeTypes,
  type BuilderNode,
  type BuilderNodeData,
} from '../components/builder/nodesTypes.ts';
import '@xyflow/react/dist/style.css';

const NODE_GAP = 80;

export function BuilderPage() {
  const { t } = useTranslation();
  useDocumentTitle(t('builder.title'));
  const [nodes, setNodes, onNodesChange] = useNodesState<BuilderNode>([
    {
      id: crypto.randomUUID(),
      type: 'action',
      position: { x: 0, y: 0 },
      deletable: false,
      data: emptyNodeData(),
    },
  ]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const hasCondition = nodes.some((node) => node.type === 'condition');
  const selectedNode = nodes.find((node) => node.selected);

  function updateNodeData(id: string, data: BuilderNodeData) {
    setNodes((current) =>
      current.map((node) => (node.id === id ? { ...node, data } : node)),
    );
  }
  const [catalogue, setCatalogue] = useState<CatalogueService[]>([]);
  const [catalogueError, setCatalogueError] = useState(false);

  useEffect(() => {
    fetchCatalogue()
      .then(setCatalogue)
      .catch(() => setCatalogueError(true));
  }, []);

  function addNode(kind: 'condition' | 'reaction') {
    setNodes((current) => [
      ...current,
      {
        id: crypto.randomUUID(),
        type: kind,
        position: { x: 0, y: current.length * NODE_GAP },
        data: emptyNodeData(),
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
      {catalogueError && (
        <p className='alert' role='alert'>
          {t('builder.errors.catalogue')}
        </p>
      )}
      <div className='builder'>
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
        <NodePanel
          node={selectedNode}
          catalogue={catalogue}
          onChange={updateNodeData}
        />
      </div>
    </div>
  );
}
