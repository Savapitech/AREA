import { useTranslation } from "react-i18next";
import { useAuth } from "../contexts/useAuth";

export function HomePage() {
  const { t } = useTranslation();
  const { user, logout } = useAuth();

  return (
    <div>
      <h1>{t("home.welcome", { email: user?.email })}</h1>
      <button type="button" className="btn btn--primary" onClick={logout}>
        {t("home.logout")}
      </button>
    </div>
  );
}
