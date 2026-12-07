import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

type Status = 'loading' | 'success' | 'invalid' | 'error';

export function ConfirmPage() {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');
  const [status, setStatus] = useState<Status>(token ? 'loading' : 'invalid');
  useDocumentTitle(t('auth.confirm.${status}.title'));
  const alreadySent = useRef(false);

  useEffect(() => {
    if (!token || alreadySent.current) return;
    alreadySent.current = true;

    api
      .GET('/auth/verify-email', { params: { query: { token } } })
      .then(({ response }) => {
        if (response.ok) setStatus('success');
        else if (response.status === 400) setStatus('invalid');
        else setStatus('error');
      })
      .catch(() => setStatus('error'));
  }, [token]);

  return (
    <div>
      <h1>{t(`auth.confirm.${status}.title`)}</h1>
      <p
        className='text-muted'
        role={status === 'loading' ? 'status' : 'alert'}
      >
        {t(`auth.confirm.${status}.message`)}
      </p>
      {status === 'success' && (
        <Link to='/login'>{t('auth.confirm.goToLogin')}</Link>
      )}
      {status === 'invalid' && (
        <Link to='/register'>{t('auth.confirm.backToRegister')}</Link>
      )}
    </div>
  );
}
