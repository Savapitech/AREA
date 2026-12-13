import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { fetchCatalogue, type CatalogueService } from '../api/catalogue';
import {
  fetchConnections,
  startConnection,
  disconnectService,
  type ServiceConnection,
} from '../api/connections';
import { useSearchParams } from 'react-router-dom';

export function ServicesPage() {
  const { t } = useTranslation();
  useDocumentTitle(t('services.title'));
  const [services, setServices] = useState<CatalogueService[]>([]);
  const [connections, setConnections] = useState<ServiceConnection[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const [actionError, setActionError] = useState<{
    service: string;
    key: string;
  } | null>(null);
  const [searchParams] = useSearchParams();
  const connectedService = searchParams.get('connected');
  const oauthFailed = searchParams.get('error') === 'oauth';

  useEffect(() => {
    Promise.all([fetchCatalogue(), fetchConnections()])
      .then(([catalogue, states]) => {
        setServices(catalogue);
        setConnections(states);
      })
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <p>{t('common.loading')}</p>;
  }

  function statusKey(name: string): string {
    const connection = connections.find((c) => c.service === name);

    if (!connection) {
      return 'services.noConnection';
    }

    if (!connection.available) {
      return 'services.unavailable';
    }

    if (connection.reconnectRequired) {
      return 'services.reconnectRequired';
    }

    return connection.connected
      ? 'services.connected'
      : 'services.notConnected';
  }

  async function handleConnect(service: string) {
    setPending(service);
    setActionError(null);

    try {
      const url = await startConnection(service);
      window.location.assign(url);
    } catch {
      setActionError({ service, key: 'services.errors.connect' });
      setPending(null);
    }
  }

  async function handleDisconnect(service: string) {
    if (!window.confirm(t('services.disconnectConfirm', { name: service }))) {
      return;
    }
    setPending(service);
    setActionError(null);

    try {
      await disconnectService(service);
      setConnections((current) =>
        current.map((c) =>
          c.service === service
            ? { ...c, connected: false, reconnectRequired: false }
            : c,
        ),
      );
    } catch {
      setActionError({ service, key: 'services.errors.disconnect' });
    } finally {
      setPending(null);
    }
  }

  function renderAction(service: string) {
    const connection = connections.find((c) => c.service === service);
    if (!connection || !connection.available) {
      return null;
    }

    if (!connection.connected || connection.reconnectRequired) {
      const reconnect = connection.reconnectRequired;
      return (
        <button
          type='button'
          className='btn btn-primary'
          aria-label={t(
            reconnect ? 'services.reconnectLabel' : 'services.connectLabel',
            { name: service },
          )}
          disabled={pending === service}
          onClick={() => handleConnect(service)}
        >
          {t(reconnect ? 'services.reconnect' : 'services.connect')}
        </button>
      );
    }
    return (
      <button
        type='button'
        className='btn btn-ghost btn-danger'
        aria-label={t('services.disconnectLabel', { name: service })}
        disabled={pending === service}
        onClick={() => handleDisconnect(service)}
      >
        {t('services.disconnect')}
      </button>
    );
  }

  return (
    <div>
      <header className='page-header'>
        <div className='page-header_title'>
          <h1>{t('services.title')}</h1>
        </div>
      </header>

      {error && (
        <p className='alert' role='alert'>
          {t('services.errors.load')}
        </p>
      )}
      {connectedService && (
        <p role='status'>
          {t('services.connectedMessage', { name: connectedService })}
        </p>
      )}
      {oauthFailed && (
        <p className='alert' role='alert'>
          {t('services.errors.oauth')}
        </p>
      )}
      <ul className='workflow-list'>
        {services.map((service) => (
          <li key={service.name} className='workflow-card'>
            <h2 className='workflow-card_name'>{service.name}</h2>
            <span className='workflow-card_status'>
              {t(statusKey(service.name))}
            </span>
            {renderAction(service.name)}
            {actionError?.service === service.name && (
              <p className='field_error workflow-card_error' role='alert'>
                {t(actionError.key)}
              </p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
