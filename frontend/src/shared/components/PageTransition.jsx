// Entree de page : leger fondu avec glissement de 10 px (simple fondu si mouvement reduit).
// A placer autour du contenu principal d'une interface interne.
export function PageTransition({ as = 'div', className = '', children, ...props }) {
  const Tag = as;
  return (
    <Tag className={`lt-page ${className}`.trim()} {...props}>
      {children}
    </Tag>
  );
}
