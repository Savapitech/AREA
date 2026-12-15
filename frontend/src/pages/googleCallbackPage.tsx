import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../contexts/useAuth';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

type Status = 'loading' | 'linkRequired' | 'error';

export function GoogleCallbackPage() {
  const { t } = useTranslation();
  const { loginWithToken, loading } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const googleError = searchParams.get('error');
  const [status, setStatus] = useState<Status>('loading');
  const alreadySent = useRef(false);
  const currentStatus = googleError ? 'error' : status;

  useDocumentTitle(t('auth.login.title'));

  useEffect(() => {
    if (loading || googleError || alreadySent.current) return;
    alreadySent.current = true;

    async function completeLogin() {
      try {
        const response = await fetch(
          `${import.meta.env.VITE_API_URL}/auth/oidc/complete`,
          {
            method: 'POST',
            credentials: 'include',
          },
        );

        if (response.status === 409) {
          setStatus('linkRequired');
          return;
        }

        if (!response.ok) {
          throw new Error('Google authentication failed.');
        }

        const data = await response.json();

        if (
          typeof data.access_token !== 'string' ||
          !data.access_token
        ) {
          throw new Error('Missing AREA access token.');
        }

        await loginWithToken(data.access_token);
        navigate('/', { replace: true });
      } catch {
        setStatus('error');
      }
    }

    void completeLogin();
  }, [loading, googleError, loginWithToken, navigate]);

  let message = t('common.loading');

  if (currentStatus === 'linkRequired') {
    message = t('auth.errors.googleLinkRequired');
  } else if (currentStatus === 'error') {
    message = t('auth.errors.unknown');
  }

  return (
    <div>
      <h1>{t('auth.login.title')}</h1>
      <p role={currentStatus === 'loading' ? 'status' : 'alert'}>
        {message}
      </p>

      {currentStatus !== 'loading' && (
        <Link
          to='/login'
          state={
            currentStatus === 'linkRequired'
              ? { googleLinkPending: true }
              : null
          }
        >
          {currentStatus === 'linkRequired'
            ? t('auth.login.linkGoogle')
            : t('auth.checkEmail.backToLogin')}
        </Link>
      )}
    </div>
  );
}
