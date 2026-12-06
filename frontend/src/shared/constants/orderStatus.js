// Libelles affiches. Doit rester aligne avec backend/src/core/constants/orderStatus.js.
export const ORDER_STATUS_LABELS = {
  PENDING_PAYMENT: 'En attente de paiement',
  PAID: 'Payée',
  ACCEPTED: 'Acceptée',
  PREPARING: 'En préparation',
  READY: 'Prête',
  DELIVERING: 'En livraison',
  COLLECTED: 'Retirée',
  DELIVERED: 'Livrée',
  PAYMENT_FAILED: 'Paiement échoué',
  CANCELLED: 'Annulée',
  REFUSED: 'Refusée',
  REFUNDED: 'Remboursée',
};

export const DELIVERY_STATUS_LABELS = {
  AVAILABLE: 'En attente d’un livreur',
  ACCEPTED: 'Livreur en route vers le restaurant',
  PICKED_UP: 'Commande récupérée',
  DELIVERING: 'En cours de livraison',
  DELIVERED: 'Livrée',
};

// Etapes affichees dans le suivi (F-42 / F-46) selon le mode de reception.
export const ORDER_STEPS = {
  DELIVERY: ['PAID', 'ACCEPTED', 'PREPARING', 'READY', 'DELIVERING', 'DELIVERED'],
  PICKUP: ['PAID', 'ACCEPTED', 'PREPARING', 'READY', 'COLLECTED'],
};

export const FINAL_FAILURE_STATUSES = ['PAYMENT_FAILED', 'CANCELLED', 'REFUSED', 'REFUNDED'];
