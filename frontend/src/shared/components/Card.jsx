import { staggerProps } from './stagger.js';

// Surface blanche avec ombre douce. interactive : elevation au survol, enfoncement a l'appui.
// accent : bande coloree en haut (orange, green, danger). staggerIndex : apparition echelonnee.
export function Card({
  as = 'div',
  interactive = false,
  accent,
  padded = true,
  panel = false,
  staggerIndex,
  className = '',
  style,
  children,
  ...props
}) {
  const Tag = as;
  const stagger = staggerProps(staggerIndex, style);
  const classes = [
    'lt-card',
    padded && 'lt-card--padded',
    panel && 'lt-card--panel',
    interactive && 'lt-card--interactive',
    stagger.className,
    className,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <Tag className={classes} data-accent={accent || undefined} style={stagger.style} {...props}>
      {children}
    </Tag>
  );
}
