import { Link, Outlet } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { LanguageSwitcher } from "../components/languageSwitcher";

export function MainLayout() {
  const { t } = useTranslation();

  return (
    <div className="main-layout">
      <header className="main-layout__header">
        <nav className="main-layout__nav">
          <Link to="/">{t("nav.home")}</Link>
        </nav>
        <LanguageSwitcher />
      </header>
      <main className="main-layout__content">
        <Outlet />
      </main>
    </div>
  );
}
