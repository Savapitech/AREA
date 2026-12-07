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
  const { login, isAuthenticated } = useAuth();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/';
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      await login(email, password);
      navigate(from, { replace: true });
    } catch {
      setError(t('auth.errors.invalidCredentials'));
    } finally {
      setLoading(false);
    }
  };
  if (isAuthenticated) {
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
        <button type='submit' className='btn btn-primary' disabled={loading}>
          {loading ? t('auth.login.submitting') : t('auth.login.submit')}
        </button>
      </form>

      <p className='card_footer'>
        {t('auth.login.noAccount')}{' '}
        <Link to='/register'>{t('auth.login.registerLink')}</Link>
      </p>
    </div>
  );
}
