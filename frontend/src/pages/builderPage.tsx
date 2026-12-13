import { Link, useNavigate, useParams } from 'react-router-dom';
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
import {
  createWorkflow,
  fetchWorkflow,
  SaveWorkflowError,
  updateWorkflow,
} from '../api/workflow';
import { toGraph, withNewIds } from '../components/builder/toGraph';
import { fromGraph } from '../components/builder/fromGraph';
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
  const { id } = useParams();
  const [loading, setLoading] = useState(id !== undefined);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  useDocumentTitle(t(id ? 'builder.editTitle' : 'builder.title'));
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

  useEffect(() => {
    if (!id) {
      return;
    }
    fetchWorkflow(id)
      .then((workflow) => {
        const graph = fromGraph(workflow);
        setName(workflow.name);
        setNodes(graph.nodes);
        setEdges(graph.edges);
      })
      .catch((err) =>
        setLoadError(
          err instanceof Error && err.message === 'notFound'
            ? 'builder.errors.notFound'
            : 'builder.errors.load',
        ),
      )
      .finally(() => setLoading(false));
  }, [id, setNodes, setEdges]);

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

  function showSaveError(err: unknown) {
    const { messages, nodeIds } = readServerErrors(
      err instanceof SaveWorkflowError ? err.messages : [],
      nodes,
    );

    setSaveErrors(messages.length > 0 ? messages : [t('builder.errors.save')]);
    setFailingNodeIds(nodeIds);
  }

  async function handleSave(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    setSaveErrors([]);
    setFailingNodeIds(new Set());
    setLocked(false);

    try {
      const graph = toGraph(nodes, edges);
      if (id) {
        await updateWorkflow(id, name.trim(), graph);
      } else {
        await createWorkflow(name.trim(), graph);
      }
      navigate('/workflows');
    } catch (err) {
      if (err instanceof SaveWorkflowError && err.locked) {
        setLocked(true);
      } else {
        showSaveError(err);
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveCopy() {
    setSaving(true);
    setSaveErrors([]);
    setFailingNodeIds(new Set());

    try {
      await createWorkflow(
        t('builder.copyName', { name: name.trim() }),
        withNewIds(toGraph(nodes, edges)),
      );
      navigate('/workflows');
    } catch (err) {
      showSaveError(err);
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <p>{t('common.loading')}</p>;
  }
  if (loadError) {
    return (
      <div>
        <p className='alert' role='alert'>
          {t(loadError)}
        </p>
        <Link to='/workflows'>{t('builder.back')}</Link>
      </div>
    );
  }
  return (
    <div>
      <header className='page-header'>
        <div className='page-header_title'>
          <h1>{t(id ? 'builder.editTitle' : 'builder.title')}</h1>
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
      {locked && (
        <div className='alert' role='alert'>
          <p>{t('builder.locked')}</p>
          <button
            type='button'
            className='btn btn-primary'
            disabled={saving}
            onClick={handleSaveCopy}
          >
            {t('builder.saveCopy')}
          </button>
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
