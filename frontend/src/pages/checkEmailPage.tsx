import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

export function CheckEmailPage() {
  const { t } = useTranslation();
  useDocumentTitle(t('auth.checkEmail.title'));
  const email = (useLocation().state as { email?: string } | null)?.email;

  return (
    <div>
      <h1>{t('auth.checkEmail.title')}</h1>
      <p className='text-muted'>
        {email
          ? t('auth.checkEmail.messageWithEmail', { email })
          : t('auth.checkEmail.message')}
      </p>
      <Link to='/login'>{t('auth.checkEmail.backToLogin')}</Link>
    </div>
  );
}
