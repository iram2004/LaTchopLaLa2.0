// Client HTTP unique : ajoute le jeton, renouvelle l'acces au besoin (refresh token),
// gere JSON et FormData, et normalise les erreurs ({ code, message, details }) de l'API.
const BASE = '/api/v1';
const REFRESH_KEY = 'latchoplala-refresh-token';
const ACCESS_KEY = 'latchoplala-access-token';
const ACTIVE_ROLE_KEY = 'latchoplala-active-role';

function storage(kind) {
  try {
    return typeof window === 'undefined' ? null : window[kind];
  } catch {
    return null;
  }
}

let accessToken = storage('sessionStorage')?.getItem(ACCESS_KEY) ?? null;
const listeners = new Set();

// Notifie l'application (AuthProvider) quand la session change ou expire.
export function onSessionChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setAccessToken(token) {
  accessToken = token;
  if (token) storage('sessionStorage')?.setItem(ACCESS_KEY, token);
  else {
    storage('sessionStorage')?.removeItem(ACCESS_KEY);
    setActiveRole(null);
  }
}

export function getAccessToken() {
  return accessToken;
}

export function setRefreshToken(token) {
  if (token) storage('localStorage')?.setItem(REFRESH_KEY, token);
  else storage('localStorage')?.removeItem(REFRESH_KEY);
}

export function getRefreshToken() {
  return storage('localStorage')?.getItem(REFRESH_KEY) ?? null;
}

export function setActiveRole(role) {
  if (role) storage('sessionStorage')?.setItem(ACTIVE_ROLE_KEY, role);
  else storage('sessionStorage')?.removeItem(ACTIVE_ROLE_KEY);
}

export function getActiveRole() {
  return storage('sessionStorage')?.getItem(ACTIVE_ROLE_KEY) ?? null;
}

// Enregistre une session { accessToken, refreshToken, user } renvoyee par login/refresh.
export function saveSession(session) {
  setAccessToken(session.accessToken);
  if (session.refreshToken) setRefreshToken(session.refreshToken);
  if (session.user?.role) setActiveRole(session.user.role);
}

export function clearSession() {
  setAccessToken(null);
  setRefreshToken(null);
  listeners.forEach((listener) => listener(null));
}

let refreshing = null;

// Renouvelle le jeton d'acces une seule fois meme si plusieurs requetes echouent ensemble.
export function refreshSession() {
  const refreshToken = getRefreshToken();
  if (!refreshToken) return Promise.resolve(null);
  if (!refreshing) {
    refreshing = fetch(`${BASE}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    })
      .then(async (res) => {
        if (!res.ok) {
          // Un autre onglet a pu renouveler (et donc revoquer) ce jeton entre-temps :
          // on ne vide la session que si le jeton stocke est toujours celui qui a echoue.
          if (getRefreshToken() !== refreshToken) return 'retry';
          clearSession();
          return null;
        }
        const session = await res.json();
        saveSession(session);
        listeners.forEach((listener) => listener(session.user));
        return session;
      })
      .catch(() => null)
      .finally(() => {
        refreshing = null;
      });
  }
  return refreshing.then((result) => (result === 'retry' ? refreshSession() : result));
}

function buildError(res, data) {
  const error = new Error(data?.message ?? 'Erreur réseau. Vérifiez que le serveur est démarré.');
  error.status = res?.status ?? 0;
  error.code = data?.code;
  error.details = data?.details;
  return error;
}

export async function api(path, { method = 'GET', body, headers, query, retry = true } = {}) {
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  const search = query
    ? `?${new URLSearchParams(
        Object.entries(query).filter(([, v]) => v !== undefined && v !== null && v !== ''),
      )}`
    : '';
  let res;
  try {
    res = await fetch(`${BASE}${path}${search}`, {
      method,
      headers: {
        ...(isForm || body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
    });
  } catch {
    throw buildError(null, null);
  }

  if (res.status === 401 && retry && accessToken && !path.startsWith('/auth/')) {
    const session = await refreshSession();
    if (session) return api(path, { method, body, headers, query, retry: false });
  }

  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw buildError(res, data);
  return data;
}

// Telechargement d'un fichier (exports Excel) avec le jeton d'acces.
export async function download(path, filename, query) {
  const search = query ? `?${new URLSearchParams(query)}` : '';
  const res = await fetch(`${BASE}${path}${search}`, {
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
  });
  if (!res.ok) throw buildError(res, await res.json().catch(() => null));
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function formatXaf(amount) {
  return `${new Intl.NumberFormat('fr-FR').format(amount ?? 0)} FCFA`;
}

export function formatDateTime(value) {
  if (!value) return '';
  return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' }).format(
    new Date(value),
  );
}
