import { useState } from 'react';

// Image par defaut d'un restaurant (devanture aux couleurs de la charte), en SVG inline :
// aucune ressource externe, toujours disponible hors ligne.
export const DEFAULT_RESTAURANT_IMAGE = `data:image/svg+xml;utf8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200">' +
    '<rect width="320" height="200" fill="#fff4e0"/>' +
    '<circle cx="268" cy="44" r="58" fill="#eaf6e9"/>' +
    '<circle cx="40" cy="176" r="46" fill="#ffe2b3"/>' +
    '<rect x="96" y="78" width="128" height="86" rx="6" fill="#ffffff" stroke="#1e5e2a" stroke-width="4"/>' +
    '<path d="M88 78h144l-10-28H98z" fill="#f39200"/>' +
    '<path d="M98 50h31l-4 28H88zM160 50h31l6 28h-37zM222 50l10 28h-35l-6-28z" fill="#ffffff" opacity=".35"/>' +
    '<rect x="146" y="118" width="28" height="46" rx="3" fill="#3aaa35"/>' +
    '<rect x="110" y="96" width="26" height="22" rx="3" fill="#eaf6e9" stroke="#1e5e2a" stroke-width="3"/>' +
    '<rect x="184" y="96" width="26" height="22" rx="3" fill="#eaf6e9" stroke="#1e5e2a" stroke-width="3"/>' +
    '<path d="M80 164h160" stroke="#1e5e2a" stroke-width="4" stroke-linecap="round"/>' +
    '</svg>',
)}`;

// Photo d'un restaurant ; l'image par defaut s'affiche si l'URL est vide ou ne se charge pas
// (ex. fichier envoye efface du stockage du serveur).
export function RestaurantImage({ src, alt = '', ...props }) {
  const [failedSrc, setFailedSrc] = useState(null);
  const usable = src && src !== failedSrc;
  return (
    <img
      alt={alt}
      {...props}
      onError={() => setFailedSrc(src)}
      src={usable ? src : DEFAULT_RESTAURANT_IMAGE}
    />
  );
}
