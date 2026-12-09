import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import {
  deleteWorkflow,
  fetchWorkflows,
  setWorkflowEnabled,
  type Workflow,
} from '../api/workflow';

export function WorkflowsPage() {
  const { t } = useTranslation();
  useDocumentTitle(t('workflows.title'));
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [status, setStatus] = useState('');

  const [toggleError, setToggleError] = useState<{
    id: string;
    key: string;
  } | null>(null);

  useEffect(() => {
    fetchWorkflows()
      .then(setWorkflows)
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <p>{t('common.loading')}</p>;
  }

  async function handleToggle(workflow: Workflow) {
    setPendingId(workflow.id);
    setToggleError(null);

    try {
      const enabled = await setWorkflowEnabled(workflow.id, !workflow.enabled);
      setWorkflows((current) =>
        current.map((w) => (w.id === workflow.id ? { ...w, enabled } : w)),
      );
    } catch (err) {
      const key =
        err instanceof Error && err.message === 'invalid'
          ? 'workflows.errors.invalid'
          : 'workflows.errors.toggle';
      setToggleError({ id: workflow.id, key });
    } finally {
      setPendingId(null);
    }
  }

  async function handleDelete(workflow: Workflow) {
    if (
      !window.confirm(t('workflows.deleteConfirm', { name: workflow.name }))
    ) {
      return;
    }
    setPendingId(workflow.id);
    setToggleError(null);
    setStatus('');

    try {
      await deleteWorkflow(workflow.id);
      setWorkflows((current) => current.filter((w) => w.id !== workflow.id));
      setStatus(t('workflows.deleted', { name: workflow.name }));
    } catch {
      setToggleError({ id: workflow.id, key: 'workflows.errors.delete' });
    } finally {
      setPendingId(null);
    }
  }
  const activeCount = workflows.filter((w) => w.enabled).length;

  return (
    <div>
      <header className='page-header'>
        <div className='page-header_title'>
          <h1>{t('workflows.title')}</h1>
          <p className='text-muted'>
            {t('workflows.count', { count: workflows.length })} ·{' '}
            {t('workflows.active', { count: activeCount })}
          </p>
        </div>
        <Link to='/workflows/new' className='btn btn-primary'>
          {t('workflows.new')}
        </Link>
      </header>
      <p className='visually-hidden' role='status'>
        {status}
      </p>
      {error && (
        <p className='alert' role='alert'>
          {t('workflows.errors.load')}
        </p>
      )}

      {!error && workflows.length === 0 && (
        <p className='text-muted'>{t('workflows.empty')}</p>
      )}

      <ul className='workflow-list'>
        {workflows.map((workflow) => (
          <li key={workflow.id} className='workflow-card'>
            <h2 className='workflow-card_name'>{workflow.name}</h2>
            <div className='workflow-card_toggle'>
              <button
                type='button'
                role='switch'
                className='switch'
                aria-checked={workflow.enabled}
                aria-label={t('workflows.toggleLabel', { name: workflow.name })}
                disabled={pendingId === workflow.id}
                onClick={() => handleToggle(workflow)}
              >
                <span className='switch_thumb' aria-hidden='true' />
              </button>
              <span className='workflow-card_status' aria-hidden='true'>
                {workflow.enabled
                  ? t('workflows.enabled')
                  : t('workflows.disabled')}
              </span>
            </div>
            <Link
              to={`/workflows/${workflow.id}`}
              className='btn btn-ghost'
              aria-label={t('workflows.editLabel', { name: workflow.name })}
            >
              {t('workflows.edit')}
            </Link>
            <button
              type='button'
              className='btn btn-ghost btn-danger'
              aria-label={t('workflows.deleteLabel', { name: workflow.name })}
              disabled={pendingId === workflow.id}
              onClick={() => handleDelete(workflow)}
            >
              {t('workflows.delete')}
            </button>
            {toggleError?.id === workflow.id && (
              <p className='field_error workflow-card_error' role='alert'>
                {t(toggleError.key)}
              </p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
