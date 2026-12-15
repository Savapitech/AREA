import { useEffect, useState, type ReactNode } from 'react';
import type { User } from './constants';
import { AuthContext } from './constants';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  async function register(email: string, password: string) {
    const response = await fetch(
      `${import.meta.env.VITE_API_URL}/auth/register`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email, password }),
      },
    );

    return response;
  }

  /**
   * Validates an AREA access token before storing it and updating the user.
   *
   * @param accessToken - Access token issued by the AREA backend.
   * @throws Error When the token cannot authenticate an AREA user.
   */
  async function loginWithToken(accessToken: string) {
    const response = await fetch(`${import.meta.env.VITE_API_URL}/auth/me`, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });

    if (!response.ok) {
      throw new Error("Impossible de récupérer l'utilisateur");
    }
    const currentUser = await response.json();
    localStorage.setItem('access_token', accessToken);
    setUser(currentUser);
  }

  async function login(email: string, password: string) {
    const response = await fetch(`${import.meta.env.VITE_API_URL}/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ email, password }),
    });

    if (!response.ok) {
      throw new Error('Identifiants incorrects ou email non vérifié');
    }

    const data = await response.json();
    await loginWithToken(data.access_token);
  }

  function logout() {
    localStorage.removeItem('access_token');
    setUser(null);
  }

  useEffect(() => {
    async function restoreSession() {
      const token = localStorage.getItem('access_token');

      if (!token) {
        setLoading(false);
        return;
      }

      try {
        const response = await fetch(
          `${import.meta.env.VITE_API_URL}/auth/me`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          },
        );

        if (!response.ok) {
          throw new Error('Session invalide');
        }

        const currentUser = await response.json();
        setUser(currentUser);
      } catch {
        localStorage.removeItem('access_token');
        setUser(null);
      } finally {
        setLoading(false);
      }
    }
    restoreSession();
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isAuthenticated: user !== null,
        login,
        loginWithToken,
        register,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
