import { AnimatedNumber } from './AnimatedNumber.jsx';
import { Card } from './Card.jsx';
import { Icon } from './Icon.jsx';

// Carte d'indicateur : icone dans une pastille, valeur en grand (compteur anime), legende.
export function StatCard({
  icon,
  label,
  value,
  format,
  hint,
  tone = 'green',
  staggerIndex,
  accent,
}) {
  return (
    <Card accent={accent} staggerIndex={staggerIndex}>
      <div className="lt-stat">
        <span aria-hidden="true" className={`lt-stat__icon lt-stat__icon--${tone}`}>
          <Icon name={icon} size={22} />
        </span>
        <div>
          <p className="lt-stat__label">{label}</p>
          <AnimatedNumber className="lt-stat__value" format={format} value={value} />
          {hint && <p className="lt-stat__hint">{hint}</p>}
        </div>
      </div>
    </Card>
  );
}
