import { Icon } from './Icon.jsx';

// Badge de statut : toujours icone + texte + couleur (jamais la couleur seule).
// tone : success (vert), pending (orange), danger (rouge), neutral (gris).
const TONE_ICONS = { success: 'check', pending: 'clock', danger: 'close', neutral: 'info' };

// Couleur de chaque statut de commande (constantes de shared/constants/orderStatus.js).
export const ORDER_STATUS_TONES = {
  PENDING_PAYMENT: 'pending',
  PAID: 'pending',
  ACCEPTED: 'success',
  PREPARING: 'pending',
  READY: 'success',
  DELIVERING: 'pending',
  COLLECTED: 'success',
  DELIVERED: 'success',
  PAYMENT_FAILED: 'danger',
  CANCELLED: 'neutral',
  REFUSED: 'danger',
  REFUNDED: 'neutral',
};

export function StatusBadge({ tone = 'neutral', icon, children, className = '' }) {
  return (
    <span className={`lt-badge lt-badge--${tone} ${className}`.trim()}>
      <Icon name={icon ?? TONE_ICONS[tone] ?? 'info'} size={14} />
      {children}
    </span>
  );
}
