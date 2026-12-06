import { usePwaInstall } from '../hooks/usePwaInstall.js';
import { Icon } from './Icon.jsx';

// Bouton « Installer l'application » : masque si le navigateur ne propose pas
// l'installation, desactive avec « Déjà installée » si l'application l'est deja.
export function InstallAppButton({ className = '' }) {
  const { status, install } = usePwaInstall();

  if (status === 'unavailable') return null;

  if (status === 'installed') {
    return (
      <button className={`install-button install-button--done ${className}`.trim()} disabled type="button">
        <Icon name="check" size={18} />
        Déjà installée
      </button>
    );
  }

  return (
    <button className={`install-button ${className}`.trim()} onClick={install} type="button">
      <Icon name="download" size={18} />
      Installer l&apos;application
    </button>
  );
}
