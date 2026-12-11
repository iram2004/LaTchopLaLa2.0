// Anneau de progression circulaire (ex. temps d'attente d'une course).
// value : 0 a 1 ; label : texte au centre ; title : description accessible.
export function ProgressRing({ value, size = 56, stroke = 5, label, title }) {
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(1, value));
  return (
    <span className="lt-ring" role="img" aria-label={title}>
      <svg aria-hidden="true" height={size} width={size}>
        <circle
          className="lt-ring__track"
          cx={size / 2}
          cy={size / 2}
          fill="none"
          r={radius}
          strokeWidth={stroke}
        />
        <circle
          className="lt-ring__value"
          cx={size / 2}
          cy={size / 2}
          fill="none"
          r={radius}
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - clamped)}
          strokeWidth={stroke}
        />
      </svg>
      {label && (
        <span aria-hidden="true" className="lt-ring__label">
          {label}
        </span>
      )}
    </span>
  );
}
