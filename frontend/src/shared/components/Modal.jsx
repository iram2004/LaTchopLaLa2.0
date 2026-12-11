import { useEffect, useId, useRef, useState } from 'react';

const EXIT_MS = 200;
const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Modale accessible : ouverture en fondu + leger zoom, fermeture symetrique ;
// Echap, clic sur le fond, focus garde dans la modale puis rendu a l'element d'origine.
// onSubmit : la modale devient un <form>. footer : boutons d'action.
export function Modal({
  open,
  onClose,
  title,
  description,
  onSubmit,
  footer,
  children,
  className = '',
}) {
  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);
  const dialogRef = useRef(null);
  const openerRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const titleId = useId();
  const descriptionId = useId();
  onCloseRef.current = onClose;

  // Montage / demontage differe pour jouer l'animation de sortie.
  useEffect(() => {
    if (open) {
      setMounted(true);
      setClosing(false);
      return undefined;
    }
    if (!mounted) return undefined;
    setClosing(true);
    const timer = setTimeout(() => {
      setMounted(false);
      setClosing(false);
    }, EXIT_MS);
    return () => clearTimeout(timer);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  // Focus initial, piege de tabulation, Echap, defilement de la page bloque.
  useEffect(() => {
    if (!open) return undefined;
    openerRef.current = document.activeElement;
    const dialog = dialogRef.current;
    const first = dialog?.querySelector('[autofocus]') ?? dialog?.querySelector(FOCUSABLE);
    (first ?? dialog)?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKey = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onCloseRef.current?.();
        return;
      }
      if (event.key !== 'Tab' || !dialog) return;
      const items = [...dialog.querySelectorAll(FOCUSABLE)];
      if (!items.length) return;
      const firstItem = items[0];
      const lastItem = items[items.length - 1];
      if (event.shiftKey && document.activeElement === firstItem) {
        event.preventDefault();
        lastItem.focus();
      } else if (!event.shiftKey && document.activeElement === lastItem) {
        event.preventDefault();
        firstItem.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
      openerRef.current?.focus?.();
    };
  }, [open]);

  if (!mounted) return null;
  const Tag = onSubmit ? 'form' : 'div';

  return (
    <div
      className={`lt-modal-backdrop${closing ? ' is-closing' : ''}`}
      onMouseDown={(event) => event.target === event.currentTarget && onClose?.()}
    >
      <Tag
        aria-describedby={description ? descriptionId : undefined}
        aria-labelledby={titleId}
        aria-modal="true"
        className={`lt-modal ${className}`.trim()}
        onSubmit={onSubmit}
        ref={dialogRef}
        role="dialog"
        tabIndex={-1}
      >
        <h2 className="lt-modal__title" id={titleId}>
          {title}
        </h2>
        {description && (
          <p className="lt-modal__description" id={descriptionId}>
            {description}
          </p>
        )}
        <div className="lt-modal__body">{children}</div>
        {footer && <div className="lt-modal__footer">{footer}</div>}
      </Tag>
    </div>
  );
}
