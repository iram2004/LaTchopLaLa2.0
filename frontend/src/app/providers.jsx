import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { CartProvider } from '../features/cart/CartContext.jsx';
import { ToastProvider } from '../shared/components/Toast.jsx';
import {
  api,
  clearSession,
  getAccessToken,
  getRefreshToken,
  onSessionChange,
  refreshSession,
  saveSession,
} from '../shared/api/client.js';

export const roleDestinations = {
  CLIENT: '/',
  RESTAURATEUR: '/restaurateur',
  COURIER: '/livreur',
  ADMIN: '/admin',
};

const AuthContext = createContext(null);

// Session : jeton d'acces (sessionStorage), refresh token (localStorage, 7 jours, revocable).
// Au chargement, on restaure l'utilisateur via /auth/me ou, a defaut, via /auth/refresh.
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);

  useEffect(() => onSessionChange((nextUser) => setUser(nextUser)), []);

  useEffect(() => {
    let cancelled = false;
    async function restore() {
      try {
        if (getAccessToken()) {
          const me = await api('/auth/me');
          if (!cancelled) setUser(me.user ?? me);
        } else if (getRefreshToken()) {
          const session = await refreshSession();
          if (!cancelled) setUser(session?.user ?? null);
        }
      } catch {
        clearSession();
      } finally {
        if (!cancelled) setReady(true);
      }
    }
    restore();
    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (email, password) => {
    const session = await api('/auth/login', { method: 'POST', body: { email, password } });
    saveSession(session);
    // Profil complet (zone, disponibilite du livreur) : la reponse de connexion est minimale.
    const me = await api('/auth/me').catch(() => session.user);
    setUser(me);
    return me;
  }, []);

  const logout = useCallback(async () => {
    const refreshToken = getRefreshToken();
    if (refreshToken) {
      await api('/auth/logout', { method: 'POST', body: { refreshToken } }).catch(() => null);
    }
    clearSession();
    setUser(null);
  }, []);

  const reloadUser = useCallback(async () => {
    const me = await api('/auth/me');
    setUser(me.user ?? me);
  }, []);

  const value = useMemo(
    () => ({ user, ready, login, logout, reloadUser }),
    [user, ready, login, logout, reloadUser],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth doit être utilisé dans un AuthProvider.');
  return context;
}

// Garde de route : connecte d'abord, puis verifie le role (le serveur verifie aussi role ET proprietaire).
export function RoleGate({ role, children }) {
  const location = useLocation();
  const { user, ready } = useAuth();

  if (!ready) {
    return (
      <p className="page-loading" role="status">
        Chargement de votre espace…
      </p>
    );
  }
  if (!user) {
    return <Navigate replace state={{ from: location.pathname }} to="/connexion" />;
  }
  const roles = Array.isArray(role) ? role : [role];
  if (!roles.includes(user.role)) {
    return <Navigate replace to={roleDestinations[user.role] ?? '/'} />;
  }
  return children;
}

export function Providers({ children }) {
  return (
    <AuthProvider>
      <CartProvider>
        <ToastProvider>{children}</ToastProvider>
      </CartProvider>
    </AuthProvider>
  );
}
