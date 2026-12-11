import { Icon } from './Icon.jsx';

// Petite coche de validation qui apparait avec un leger rebond.
export function AnimatedCheck({ size = 16, className = '' }) {
  return (
    <span aria-hidden="true" className={`lt-check ${className}`.trim()}>
      <Icon name="check" size={size} />
    </span>
  );
}
