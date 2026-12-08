// Temps reel : une seule connexion SSE partagee vers le flux existant /notifications/stream.
// Chaque notification (commande payee, acceptee, en preparation, prete, livree, annulee...)
// declenche un rafraichissement immediat des ecrans abonnes. Le polling 5 s reste le filet
// de securite si le flux est coupe (proxy qui bufferise, reseau mobile, jeton expire).
import { getAccessToken } from '../api/client.js';

const STREAM_URL = '/api/v1/notifications/stream';
const RECONNECT_MS = 5000;

const listeners = new Set();
let source = null;
let reconnectTimer = null;
let connected = false;

function emit(event) {
  for (const listener of listeners) {
    try {
      listener(event);
    } catch {
      // un abonne defaillant n'interrompt pas les autres
    }
  }
}

function close() {
  clearTimeout(reconnectTimer);
  reconnectTimer = null;
  if (source) source.close();
  source = null;
  connected = false;
}

function connect() {
  if (typeof window === 'undefined' || typeof window.EventSource !== 'function') return;
  const token = getAccessToken();
  if (!token || source) return;
  // EventSource ne permet pas d'en-tete Authorization : le jeton d'acces (15 min) passe en
  // parametre, comme le prevoit deja authenticateSse cote serveur.
  source = new window.EventSource(`${STREAM_URL}?token=${encodeURIComponent(token)}`);
  source.addEventListener('connected', () => {
    connected = true;
  });
  source.addEventListener('notification', (message) => {
    let payload = null;
    try {
      payload = JSON.parse(message.data);
    } catch {
      payload = null;
    }
    emit(payload);
  });
  source.onerror = () => {
    // Jeton expire ou coupure : on ferme et on retente avec le jeton courant (rafraichi par l'API).
    close();
    if (listeners.size > 0) reconnectTimer = setTimeout(connect, RECONNECT_MS);
  };
}

export function subscribeLiveEvents(listener) {
  listeners.add(listener);
  connect();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) close();
  };
}

export function isLiveConnected() {
  return connected;
}
