import { Link, Outlet } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { LanguageSwitcher } from '../components/languageSwitcher';

export function MainLayout() {
  const { t } = useTranslation();

  return (
    <div className='main-layout'>
      <header className='main-layout_header'>
        <nav className='main-layout_nav'>
          <Link to='/'>{t('nav.home')}</Link>
          <Link to='/workflows'>{t('nav.workflows')}</Link>
          <Link to='/services'>{t('nav.services')}</Link>
        </nav>
        <LanguageSwitcher />
      </header>
      <main className='main-layout_content'>
        <Outlet />
      </main>
    </div>
  );
}
