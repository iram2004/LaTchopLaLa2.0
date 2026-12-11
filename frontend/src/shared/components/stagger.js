// Apparition echelonnee des listes : 50 ms entre elements, limitee aux 12 premiers.
export const STAGGER_LIMIT = 12;

export function staggerProps(index, style) {
  if (index === undefined || index === null || index >= STAGGER_LIMIT) {
    return { className: '', style };
  }
  return { className: 'lt-stagger-item', style: { ...style, '--lt-i': index } };
}
