import { useTranslation } from 'react-i18next';

export function LanguageSwitcher() {
  const { i18n } = useTranslation();

  const toggleLanguage = () => {
    const nextLang = i18n.resolvedLanguage === 'fr' ? 'en' : 'fr';
    i18n.changeLanguage(nextLang);
  };

  return (
    <button onClick={toggleLanguage}>
      {i18n.resolvedLanguage === 'fr' ? 'EN' : 'FR'}
    </button>
  );
}
