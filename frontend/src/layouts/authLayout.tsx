import { Outlet } from "react-router-dom";
import { LanguageSwitcher } from "../components/languageSwitcher";

export function AuthLayout() {
  return (
    <div
      style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}
    >
      <header
        style={{ display: "flex", justifyContent: "flex-end", padding: "1rem" }}
      >
        <LanguageSwitcher />
      </header>
      <main
        style={{
          flex: 1,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "1rem",
        }}
      >
        <div style={{ width: "100%", maxWidth: "400px" }}>
          <Outlet />
        </div>
      </main>
    </div>
  );
}
