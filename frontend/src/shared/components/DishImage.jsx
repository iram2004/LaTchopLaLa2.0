import { useState } from 'react';

// Image par defaut d'un plat (assiette aux couleurs de la charte), en SVG inline :
// aucune ressource externe, toujours disponible hors ligne.
export const DEFAULT_DISH_IMAGE = `data:image/svg+xml;utf8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">' +
    '<rect width="120" height="120" fill="#fff4e0"/>' +
    '<circle cx="60" cy="62" r="34" fill="#ffffff" stroke="#f29200" stroke-width="4"/>' +
    '<circle cx="60" cy="62" r="20" fill="none" stroke="#f9c56b" stroke-width="3"/>' +
    '<path d="M22 34v18m-4-18v12a4 4 0 0 0 8 0V34M98 34c-5 3-6 10-6 16h6v20" fill="none" stroke="#3aaa35" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>' +
    '</svg>',
)}`;

// Photo d'un plat ; l'image par defaut s'affiche si l'URL est vide ou ne se charge pas.
export function DishImage({ src, alt = '', className }) {
  const [failedSrc, setFailedSrc] = useState(null);
  const usable = src && src !== failedSrc;
  return (
    <img
      alt={alt}
      className={className}
      loading="lazy"
      onError={() => setFailedSrc(src)}
      src={usable ? src : DEFAULT_DISH_IMAGE}
    />
  );
}
