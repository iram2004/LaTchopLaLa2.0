import { useCallback, useSyncExternalStore } from 'react';

// Etat partage par tous les boutons d'installation de la page.
let promptEvent = null;
let installed = false;
const listeners = new Set();

function notify() {
  listeners.forEach((listener) => listener());
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function isStandalone() {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  );
}

function getStatus() {
  if (installed) return 'installed';
  return promptEvent ? 'available' : 'unavailable';
}

// Ecoute des le chargement du module : l'evenement peut arriver avant le rendu du bouton.
if (typeof window !== 'undefined') {
  installed = isStandalone();
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    promptEvent = event;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    installed = true;
    promptEvent = null;
    notify();
  });
}

// Installation PWA : memorise l'evenement beforeinstallprompt (Chrome, Edge, Android)
// et l'affiche au clic. status : 'unavailable' | 'available' | 'installed'.
export function usePwaInstall() {
  const status = useSyncExternalStore(subscribe, getStatus, () => 'unavailable');

  const install = useCallback(async () => {
    const event = promptEvent;
    if (!event) return;
    event.prompt();
    const choice = await event.userChoice.catch(() => null);
    // L'evenement ne peut servir qu'une fois.
    promptEvent = null;
    if (choice?.outcome === 'accepted') installed = true;
    notify();
  }, []);

  return { status, install };
}
