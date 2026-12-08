import { useEffect, useRef } from 'react';
import { subscribeLiveEvents } from '../realtime/liveEvents.js';

// Rafraichissement periodique (suivi et alertes toutes les 5 s, decision du projet)
// + rafraichissement immediat a chaque evenement temps reel (SSE) recu par l'utilisateur.
// Le rafraichissement periodique est suspendu quand l'onglet est masque.
export function usePolling(callback, intervalMs = 5000, enabled = true) {
  const saved = useRef(callback);
  saved.current = callback;

  useEffect(() => {
    if (!enabled) return undefined;
    saved.current();
    const timer = setInterval(() => {
      if (document.visibilityState !== 'hidden') saved.current();
    }, intervalMs);
    // Plusieurs notifications rapprochees -> un seul rafraichissement.
    let pending = null;
    const unsubscribe = subscribeLiveEvents(() => {
      clearTimeout(pending);
      pending = setTimeout(() => saved.current(), 300);
    });
    return () => {
      clearInterval(timer);
      clearTimeout(pending);
      unsubscribe();
    };
  }, [intervalMs, enabled]);
}
