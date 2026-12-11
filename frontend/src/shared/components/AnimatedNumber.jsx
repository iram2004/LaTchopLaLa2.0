import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from '../hooks/useReducedMotion.js';

// Chiffre cle anime (compteur) quand il arrive a l'ecran. Les lecteurs d'ecran lisent
// directement la valeur finale ; mouvement reduit : valeur affichee immediatement.
export function AnimatedNumber({
  value,
  format = (n) => String(n),
  duration = 700,
  className = '',
}) {
  const target = Number(value) || 0;
  const reduced = useReducedMotion();
  const ref = useRef(null);
  const shown = useRef(0);
  const [display, setDisplay] = useState(reduced ? target : 0);

  useEffect(() => {
    if (reduced) {
      shown.current = target;
      setDisplay(target);
      return undefined;
    }
    let frame;
    let observer;
    const animate = () => {
      const from = shown.current;
      const startedAt = performance.now();
      const step = (now) => {
        const progress = Math.min(1, (now - startedAt) / duration);
        const eased = 1 - (1 - progress) ** 3;
        const next = Math.round(from + (target - from) * eased);
        shown.current = next;
        setDisplay(next);
        if (progress < 1) frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    };
    if (typeof IntersectionObserver === 'undefined' || !ref.current) {
      animate();
    } else {
      observer = new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          animate();
        }
      });
      observer.observe(ref.current);
    }
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
    };
  }, [target, duration, reduced]);

  return (
    <span className={className} ref={ref}>
      <span aria-hidden="true">{format(display)}</span>
      <span className="sr-only">{format(target)}</span>
    </span>
  );
}
