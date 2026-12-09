import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { fetchWorkflows, type Workflow } from '../api/workflow';

export function WorkflowsPage() {
  const { t } = useTranslation();
  useDocumentTitle(t('workflows.title'));
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    fetchWorkflows()
      .then(setWorkflows)
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <p>{t('common.loading')}</p>;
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
            <span className='workflow-card_status'>
              {workflow.enabled
                ? t('workflows.enabled')
                : t('workflows.disabled')}
            </span>
            <Link
              to={`/workflows/${workflow.id}`}
              className='btn btn-ghost'
              aria-label={t('workflows.editLabel', { name: workflow.name })}
            >
              {t('workflows.edit')}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
