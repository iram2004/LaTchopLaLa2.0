import { AnimatedCheck } from './AnimatedCheck.jsx';

// Frise d'etapes d'une commande : la barre se remplit avec une transition,
// l'etape en cours pulse doucement. Verticale sur mobile.
// steps : [{ id, label, meta? }] ; currentIndex : index de l'etape atteinte (-1 si aucune).
export function ProgressSteps({
  steps,
  currentIndex,
  label = 'Étapes de la commande',
  finished = false,
}) {
  const count = steps.length;
  const progress = count > 1 ? Math.max(0, Math.min(currentIndex, count - 1)) / (count - 1) : 0;
  return (
    <div
      className="lt-steps-wrap"
      style={{ '--lt-steps-count': count, '--lt-steps-progress': progress }}
    >
      <span aria-hidden="true" className="lt-steps__track" />
      <span aria-hidden="true" className="lt-steps__fill" />
      <ol aria-label={label} className="lt-steps">
        {steps.map((step, index) => {
          const done = index < currentIndex || (finished && index === currentIndex);
          const current = index === currentIndex && !finished;
          return (
            <li
              aria-current={current ? 'step' : undefined}
              className={`lt-steps__item${done ? ' is-done' : ''}${current ? ' is-current' : ''}`}
              key={step.id}
            >
              <span aria-hidden="true" className="lt-steps__dot">
                {done ? <AnimatedCheck size={15} /> : index + 1}
              </span>
              <span className="lt-steps__text">
                <span className="lt-steps__label">
                  {step.label}
                  <span className="sr-only">
                    {done ? ' : terminée' : current ? ' : en cours' : ' : à venir'}
                  </span>
                </span>
                {step.meta && <small className="lt-steps__meta">{step.meta}</small>}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
