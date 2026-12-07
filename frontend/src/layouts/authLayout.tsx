import { Outlet } from "react-router-dom";
import { LanguageSwitcher } from "../components/languageSwitcher";

export function AuthLayout() {
  return (
    <div className="auth-layout">
      <header className="auth-layout__header">
        <span className="brand">AREA</span>
        <LanguageSwitcher />
      </header>
      <main className="auth-layout__main">
        <div className="card">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
