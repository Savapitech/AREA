import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type SubmitEvent,
} from 'react';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { canConnect } from '../components/builder/rules.ts';
import { fetchCatalogue, type CatalogueService } from '../api/catalogue';
import { NodePanel } from '../components/builder/nodesPanel';
import { createWorkflow, SaveWorkflowError } from '../api/workflow';
import { toGraph } from '../components/builder/toGraph';
import { readServerErrors } from '../components/builder/serverErrors';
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
  nextNodeName,
  type BuilderNode,
  type BuilderNodeData,
} from '../components/builder/nodesTypes.ts';
import '@xyflow/react/dist/style.css';

const NODE_GAP = 80;

export function BuilderPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveErrors, setSaveErrors] = useState<string[]>([]);
  useDocumentTitle(t('builder.title'));
  const [nodes, setNodes, onNodesChange] = useNodesState<BuilderNode>([
    {
      id: crypto.randomUUID(),
      type: 'action',
      position: { x: 0, y: 0 },
      deletable: false,
      data: emptyNodeData('trigger'),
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
        data: emptyNodeData(nextNodeName(kind, current)),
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

  const [failingNodeIds, setFailingNodeIds] = useState<Set<string>>(new Set());

  const displayedNodes = useMemo(
    () =>
      nodes.map((node) =>
        failingNodeIds.has(node.id)
          ? { ...node, className: 'builder-node-failing' }
          : node,
      ),
    [nodes, failingNodeIds],
  );
  async function handleSave(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    setSaveErrors([]);
    setFailingNodeIds(new Set());

    try {
      await createWorkflow(name.trim(), toGraph(nodes, edges));
      navigate('/workflows');
    } catch (err) {
      const { messages, nodeIds } = readServerErrors(
        err instanceof SaveWorkflowError ? err.messages : [],
        nodes,
      );

      setSaveErrors(
        messages.length > 0 ? messages : [t('builder.errors.save')],
      );
      setFailingNodeIds(nodeIds);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <header className='page-header'>
        <div className='page-header_title'>
          <h1>{t('builder.title')}</h1>
          <p>
            <Link to='/workflows'>{t('builder.back')}</Link>
          </p>
        </div>
        <form className='builder_form' onSubmit={handleSave}>
          <div className='field'>
            <label htmlFor='workflow-name' className='field_label'>
              {t('builder.name')}
            </label>
            <input
              id='workflow-name'
              className='input'
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={255}
              required
            />
          </div>
          <button type='submit' className='btn btn-primary' disabled={saving}>
            {saving ? t('builder.saving') : t('builder.save')}
          </button>
        </form>
      </header>
      {saveErrors.length > 0 && (
        <div className='alert' role='alert'>
          <p>{t('builder.errors.saveTitle')}</p>
          <ul>
            {saveErrors.map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        </div>
      )}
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
            nodes={displayedNodes}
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
          nodes={nodes}
          edges={edges}
          catalogue={catalogue}
          onChange={updateNodeData}
        />
      </div>
    </div>
  );
}
