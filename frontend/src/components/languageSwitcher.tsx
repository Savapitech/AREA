import { useTranslation } from "react-i18next";

export function LanguageSwitcher() {
  const { i18n } = useTranslation();

  const toggleLanguage = () => {
    const nextLang = i18n.resolvedLanguage === "fr" ? "en" : "fr";
    i18n.changeLanguage(nextLang);
  };

  return (
    <button
      type="button"
      className="btn btn--ghost"
      onClick={toggleLanguage}
      aria-label={
        i18n.resolvedLanguage === "fr"
          ? "Switch to English"
          : "Passer en français"
      }
    >
      {i18n.resolvedLanguage === "fr" ? "EN" : "FR"}
    </button>
  );
}
