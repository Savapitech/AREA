import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../api/client";

export function RegisterPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password.length < 12) {
      setError(t("auth.errors.passwordTooShort"));
      return;
    }
    if (password !== confirmPassword) {
      setError(t("auth.errors.passwordMismatch"));
      return;
    }

    setLoading(true);
    try {
      const { response } = await api.POST("/auth/register", {
        body: { email, password },
      });

      if (response.ok) {
        navigate("/register/check-email", { state: { email } });
      } else if (response.status === 409) {
        setError(t("auth.errors.emailTaken"));
      } else if (response.status === 400) {
        setError(t("auth.errors.invalidData"));
      } else {
        setError(t("auth.errors.unknown"));
      }
    } catch {
      setError(t("auth.errors.network"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <h1>{t("auth.register.title")}</h1>
      <form
        onSubmit={handleSubmit}
        noValidate
        style={{ display: "flex", flexDirection: "column", gap: "1rem" }}
      >
        <label
          style={{ display: "flex", flexDirection: "column", gap: "0.25rem" }}
        >
          <span>{t("auth.register.email")}</span>
          <input
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </label>

        <label
          style={{ display: "flex", flexDirection: "column", gap: "0.25rem" }}
        >
          <span>{t("auth.register.password")}</span>
          <input
            type="password"
            autoComplete="new-password"
            maxLength={72}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <small>{t("auth.register.passwordHint")}</small>
        </label>

        <label
          style={{ display: "flex", flexDirection: "column", gap: "0.25rem" }}
        >
          <span>{t("auth.register.confirmPassword")}</span>
          <input
            type="password"
            autoComplete="new-password"
            maxLength={72}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            required
          />
        </label>

        {error && (
          <p role="alert" style={{ color: "red", margin: 0 }}>
            {error}
          </p>
        )}

        <button type="submit" disabled={loading}>
          {loading ? t("auth.register.submitting") : t("auth.register.submit")}
        </button>
      </form>

      <p style={{ marginTop: "1rem" }}>
        {t("auth.register.hasAccount")}{" "}
        <Link to="/login">{t("auth.register.loginLink")}</Link>
      </p>
    </div>
  );
}
