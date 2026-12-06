import { useEffect, useRef } from 'react';

// Rafraichissement periodique (suivi et alertes toutes les 5 s, decision du projet).
// Le rafraichissement est suspendu quand l'onglet est masque.
export function usePolling(callback, intervalMs = 5000, enabled = true) {
  const saved = useRef(callback);
  saved.current = callback;

  useEffect(() => {
    if (!enabled) return undefined;
    saved.current();
    const timer = setInterval(() => {
      if (document.visibilityState !== 'hidden') saved.current();
    }, intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs, enabled]);
}
