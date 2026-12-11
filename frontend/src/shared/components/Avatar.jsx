// Avatar aux initiales (2 lettres), couleur stable selon le nom.
export function initials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

export function Avatar({ name, size = 40, className = '' }) {
  const tone = [...String(name ?? '')].reduce((sum, char) => sum + char.charCodeAt(0), 0) % 2;
  return (
    <span
      aria-hidden="true"
      className={`lt-avatar lt-avatar--${tone ? 'orange' : 'green'} ${className}`.trim()}
      style={{ width: size, height: size, fontSize: size * 0.38 }}
    >
      {initials(name)}
    </span>
  );
}
