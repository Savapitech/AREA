import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../contexts/useAuth';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

export function LoginPage() {
  const { t } = useTranslation();
  useDocumentTitle(t('auth.login.title'));
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const { login, isAuthenticated, loading: authLoading } = useAuth();
  const location = useLocation();
  const loginState = location.state as {
    from?: string;
    googleLinkPending?: boolean;
  } | null;
  const from = loginState?.from ?? '/';
  const googleLinkPending = loginState?.googleLinkPending === true;
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  async function handleGoogleLogin() {
    if (loading || googleLoading || authLoading) return;

    setError(null);
    setGoogleLoading(true);

    try {
      const callbackURL = new URL('/google/callback', window.location.origin)
        .href;

      const response = await fetch(
        `${import.meta.env.VITE_API_URL}/auth/oidc/sign-in/social`,
        {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            provider: 'google',
            callbackURL,
            errorCallbackURL: callbackURL,
            disableRedirect: true,
          }),
        },
      );

      if (!response.ok) {
        throw new Error('Google authentication could not start.');
      }

      const data = await response.json();
      const authorizationURL = new URL(data.url);

      if (authorizationURL.origin !== 'https://accounts.google.com') {
        throw new Error('Invalid Google authorization URL.');
      }

      window.location.assign(authorizationURL.href);
    } catch {
      setError(t('auth.errors.unknown'));
      setGoogleLoading(false);
    }
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (loading || googleLoading || authLoading) return;
    setError(null);
    setLoading(true);
    let localLoginSucceeded = false;
    try {
      await login(email, password);
      localLoginSucceeded = true;
      if (googleLinkPending) {
        const accessToken = localStorage.getItem('access_token');
        if (!accessToken) {
          throw new Error('Missing AREA access token.');
        }
        const response = await fetch(
          `${import.meta.env.VITE_API_URL}/auth/oidc/link`,
          {
            method: 'POST',
            credentials: 'include',
            headers: {
              Authorization: `Bearer ${accessToken}`,
            },
          },
        );
        if (!response.ok) {
          throw new Error('Google account linking failed.');
        }
      }
      navigate(from, { replace: true });
    } catch {
      setError(
        t(
          localLoginSucceeded
            ? 'auth.errors.googleLinkFailed'
            : 'auth.errors.invalidCredentials',
        ),
      );
    } finally {
      setLoading(false);
    }
  };
  if (isAuthenticated && !googleLinkPending) {
    return <Navigate to={from} replace />;
  }

  return (
    <div>
      <h1>{t('auth.login.title')}</h1>
      <p className='text-muted form_required'>{t('common.requiredFields')}</p>
      <form className='form' onSubmit={handleSubmit}>
        <div className='field'>
          <label htmlFor='login-email' className='field_label'>
            {t('auth.login.email')}
          </label>
          <input
            id='login-email'
            className='input'
            type='email'
            autoComplete='email'
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder='Email'
            required
          />
        </div>
        <div className='field'>
          <label htmlFor='login-password' className='field_label'>
            {t('auth.login.password')}
          </label>
          <input
            id='login-password'
            className='input'
            autoComplete='current-password'
            type='password'
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder='Password'
            required
          />
        </div>
        {error && (
          <p className='alert' role='alert'>
            {error}
          </p>
        )}
        <button
          type='submit'
          className='btn btn-primary'
          disabled={loading || googleLoading || authLoading}
        >
          {loading ? t('auth.login.submitting') : t('auth.login.submit')}
        </button>

        {!googleLinkPending && (
          <button
            type='button'
            className='btn btn-ghost'
            onClick={handleGoogleLogin}
            disabled={loading || googleLoading || authLoading}
          >
            {googleLoading ? t('common.loading') : t('auth.login.google')}
          </button>
        )}
      </form>

      <p className='card_footer'>
        {t('auth.login.noAccount')}{' '}
        <Link to='/register'>{t('auth.login.registerLink')}</Link>
      </p>
    </div>
  );
}
