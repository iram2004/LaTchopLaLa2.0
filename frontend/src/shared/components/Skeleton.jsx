// Squelettes de chargement : remplacent les « Chargement… » en texte brut.
// Le conteneur annonce le chargement aux lecteurs d'ecran (role status).
export function Skeleton({ width = '100%', height = 14, radius, className = '' }) {
  return (
    <span
      aria-hidden="true"
      className={`lt-skeleton ${className}`.trim()}
      style={{ width, height, borderRadius: radius }}
    />
  );
}

export function SkeletonText({ lines = 3 }) {
  return (
    <span className="lt-skeleton-stack" aria-hidden="true">
      {Array.from({ length: lines }, (_, index) => (
        <Skeleton key={index} width={index === lines - 1 ? '60%' : '100%'} />
      ))}
    </span>
  );
}

// Carte fantome : bloc image optionnel + lignes de texte.
export function SkeletonCard({ media = false, lines = 2 }) {
  return (
    <div className="lt-card lt-card--padded" aria-hidden="true">
      {media && <Skeleton height={120} radius={10} className="mb-4" />}
      <Skeleton width="55%" height={18} className="mb-3" />
      <SkeletonText lines={lines} />
    </div>
  );
}

export function SkeletonList({ count = 3, media = false, grid = false, label = 'Chargement…' }) {
  return (
    <div className={grid ? 'lt-skeleton-grid' : 'lt-skeleton-stack'} role="status">
      <span className="sr-only">{label}</span>
      {Array.from({ length: count }, (_, index) => (
        <SkeletonCard key={index} media={media} />
      ))}
    </div>
  );
}
