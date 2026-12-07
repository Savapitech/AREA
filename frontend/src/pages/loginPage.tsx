import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAuth } from "../contexts/useAuth";
import { useDocumentTitle } from "../hooks/useDocumentTitle";

export function LoginPage() {
  const { t } = useTranslation();
  useDocumentTitle(t("auth.login.title"));
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { login, isAuthenticated } = useAuth();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? "/";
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
      setError(t("auth.errors.invalidCredentials"));
    } finally {
      setLoading(false);
    }
  };
  if (isAuthenticated) {
    return <Navigate to={from} replace />;
  }

  return (
    <div>
      <h1>{t("auth.login.title")}</h1>
      <p className="text-muted form__required">{t("common.requiredFields")}</p>
      <form className="form" onSubmit={handleSubmit}>
        <label className="field">
          <span className="field__label">{t("auth.login.email")}</span>
          <input
            className="input"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </label>
        <label className="field">
          <span className="field__label">{t("auth.login.password")}</span>
          <input
            className="input"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </label>
        {error && (
          <p className="alert" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="btn btn--primary" disabled={loading}>
          {loading ? t("auth.login.submitting") : t("auth.login.submit")}
        </button>
      </form>

      <p className="card__footer">
        {t("auth.login.noAccount")}{" "}
        <Link to="/register">{t("auth.login.registerLink")}</Link>
      </p>
    </div>
  );
}
