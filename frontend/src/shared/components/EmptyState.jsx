// Etat vide : petite illustration SVG aux couleurs de la charte, message court et action.
// Illustrations : cart, orders, deliveries, search, menu, generic.
const C = {
  orange: '#F39200',
  orangeSoft: '#FFF4E0',
  green: '#3AAA35',
  greenDark: '#1E5E2A',
  greenSoft: '#EAF6E9',
  line: '#E7E9E5',
};

const ART = {
  cart: (
    <>
      <circle cx="66" cy="60" r="50" fill={C.orangeSoft} />
      <path
        d="M30 38h10l8 34h34l8-24H45"
        fill="none"
        stroke={C.greenDark}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="5"
      />
      <circle cx="54" cy="84" r="5" fill={C.orange} />
      <circle cx="78" cy="84" r="5" fill={C.orange} />
      <path d="M58 54h18" stroke={C.green} strokeLinecap="round" strokeWidth="4" />
    </>
  ),
  orders: (
    <>
      <circle cx="66" cy="60" r="50" fill={C.greenSoft} />
      <rect
        x="42"
        y="26"
        width="48"
        height="64"
        rx="7"
        fill="#fff"
        stroke={C.greenDark}
        strokeWidth="4"
      />
      <path d="M52 44h28M52 56h28M52 68h16" stroke={C.line} strokeLinecap="round" strokeWidth="5" />
      <circle cx="86" cy="82" r="13" fill={C.orange} />
      <path
        d="m80 82 4 4 8-8"
        fill="none"
        stroke="#fff"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="3.5"
      />
    </>
  ),
  deliveries: (
    <>
      <circle cx="66" cy="60" r="50" fill={C.orangeSoft} />
      <path d="M22 92h88" stroke={C.line} strokeLinecap="round" strokeWidth="4" />
      <rect x="36" y="46" width="30" height="24" rx="4" fill={C.orange} />
      <path
        d="M66 56h14l10 14v8H66z"
        fill="#fff"
        stroke={C.greenDark}
        strokeLinejoin="round"
        strokeWidth="4"
      />
      <circle cx="48" cy="80" r="8" fill="#fff" stroke={C.greenDark} strokeWidth="4" />
      <circle cx="86" cy="80" r="8" fill="#fff" stroke={C.greenDark} strokeWidth="4" />
      <path d="M24 52h8M20 62h10" stroke={C.green} strokeLinecap="round" strokeWidth="4" />
    </>
  ),
  search: (
    <>
      <circle cx="66" cy="60" r="50" fill={C.greenSoft} />
      <circle cx="60" cy="54" r="20" fill="#fff" stroke={C.greenDark} strokeWidth="5" />
      <path d="m75 69 16 16" stroke={C.orange} strokeLinecap="round" strokeWidth="7" />
      <path d="M52 54h16" stroke={C.line} strokeLinecap="round" strokeWidth="4" />
    </>
  ),
  menu: (
    <>
      <circle cx="66" cy="60" r="50" fill={C.orangeSoft} />
      <circle cx="66" cy="62" r="26" fill="#fff" stroke={C.orange} strokeWidth="5" />
      <circle cx="66" cy="62" r="14" fill="none" stroke={C.line} strokeWidth="4" />
      <path
        d="M30 34v20m-5-20v12a5 5 0 0 0 10 0V34M102 34c-6 3-7 11-7 18h7v26"
        fill="none"
        stroke={C.green}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="4"
      />
    </>
  ),
  generic: (
    <>
      <circle cx="66" cy="60" r="50" fill={C.greenSoft} />
      <rect
        x="40"
        y="36"
        width="52"
        height="44"
        rx="8"
        fill="#fff"
        stroke={C.greenDark}
        strokeWidth="4"
      />
      <path
        d="M40 56h14l4 8h16l4-8h14"
        fill="none"
        stroke={C.orange}
        strokeLinejoin="round"
        strokeWidth="4"
      />
    </>
  ),
};

export function EmptyState({
  illustration = 'generic',
  title,
  description,
  action,
  className = '',
}) {
  return (
    <div className={`lt-empty ${className}`.trim()}>
      <svg aria-hidden="true" className="lt-empty__art" focusable="false" viewBox="0 0 132 120">
        {ART[illustration] ?? ART.generic}
      </svg>
      <p className="lt-empty__title">{title}</p>
      {description && <p className="lt-empty__text">{description}</p>}
      {action && <div className="lt-empty__action">{action}</div>}
    </div>
  );
}
