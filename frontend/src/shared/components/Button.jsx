// Bouton de la charte. Variantes : primary (orange), secondary (vert), outline, danger...
// loading : spinner + aria-busy, le bouton reste a la meme taille et n'est plus cliquable.
export function Button({
  children,
  href,
  variant = 'primary',
  className = '',
  loading = false,
  disabled,
  ...props
}) {
  const classes = `button button--${variant}${loading ? ' is-loading' : ''} ${className}`.trim();

  if (href) {
    return (
      <a className={classes} href={href} {...props}>
        {children}
      </a>
    );
  }

  return (
    <button
      aria-busy={loading || undefined}
      className={classes}
      disabled={disabled || loading}
      type="button"
      {...props}
    >
      {loading ? (
        <>
          <span className="lt-button__label">{children}</span>
          <span aria-hidden="true" className="lt-spinner" />
          <span className="sr-only">Chargement…</span>
        </>
      ) : (
        children
      )}
    </button>
  );
}
