import { Link, Outlet } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { LanguageSwitcher } from '../components/languageSwitcher';

export function MainLayout() {
  const { t } = useTranslation();

  return (
    <div>
      <header
        style={{
          display: 'flex',
          gap: '1rem',
          padding: '1rem',
          borderBottom: '1px solid #ccc',
        }}
      >
        <nav style={{ flex: 1 }}>
          <Link to='/'>{t('nav.home')}</Link>
        </nav>
        <LanguageSwitcher />
      </header>
      <main style={{ padding: '1rem' }}>
        <Outlet />
      </main>
    </div>
  );
}
