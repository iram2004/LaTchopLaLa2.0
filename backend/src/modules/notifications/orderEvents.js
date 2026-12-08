// Evenements metier d'une commande -> notifications (base + SSE + e-mail), F-40 / F-43 / F-47.
// Appeles APRES la validation des transactions : un echec d'envoi n'annule jamais l'action.
import { prisma } from '../../core/prisma.js';
import { logger } from '../../core/logger.js';
import { notify, notifyMany } from './service.js';

const fmt = (amount) => `${new Intl.NumberFormat('fr-FR').format(amount)} XAF`;

async function loadOrder(orderId) {
  return prisma.order.findUnique({
    where: { id: orderId },
    include: {
      restaurant: { select: { id: true, name: true, ownerId: true, deliveryZone: true } },
      delivery: true,
    },
  });
}

// Encapsule chaque evenement : ne leve jamais.
const safe =
  (name, fn) =>
  async (...args) => {
    try {
      return await fn(...args);
    } catch (error) {
      logger.warn({ err: error, event: name }, 'Evenement de notification non traite');
      return null;
    }
  };

export const orderPaid = safe('orderPaid', async (orderId) => {
  const order = await loadOrder(orderId);
  if (!order) return;
  const cash = order.paymentMethod === 'CASH';
  // F-40 : alerte immediate du restaurateur (SSE + liste des notifications).
  await notify(order.restaurant.ownerId, {
    type: 'ORDER_NEW',
    content: `Nouvelle commande ${order.number} (${fmt(order.total)})${cash ? ' - paiement a la livraison' : ''} : a accepter ou refuser.`,
  });
  // F-47 : e-mail de confirmation au client.
  await notify(order.clientId, {
    type: 'ORDER_CONFIRMED',
    content: `Votre commande ${order.number} chez ${order.restaurant.name} est confirmee.`,
    email: true,
    subject: `LaTchopLaLa - commande ${order.number} confirmee`,
    emailText: [
      `Votre commande ${order.number} chez ${order.restaurant.name} est confirmee.`,
      `Montant : ${fmt(order.total)}${cash ? ' (a regler en especes a la livraison)' : ' (paiement recu)'}.`,
      'Vous serez prevenu(e) des que le restaurant l’aura acceptee.',
    ].join('\n'),
  });
});

export const orderPaymentFailed = safe('orderPaymentFailed', async (orderId) => {
  const order = await loadOrder(orderId);
  if (!order) return;
  await notify(order.clientId, {
    type: 'PAYMENT_FAILED',
    content: `Le paiement de la commande ${order.number} n'a pas abouti. Vous pouvez reessayer depuis votre commande.`,
    email: true,
  });
});

export const orderAccepted = safe('orderAccepted', async (orderId) => {
  const order = await loadOrder(orderId);
  if (!order) return;
  await notify(order.clientId, {
    type: 'ORDER_ACCEPTED',
    content: `${order.restaurant.name} a accepte votre commande ${order.number}.`,
    email: true,
    subject: `LaTchopLaLa - commande ${order.number} acceptee`,
  });
});

export const orderRefused = safe('orderRefused', async (orderId) => {
  const order = await loadOrder(orderId);
  if (!order) return;
  await notify(order.clientId, {
    type: 'ORDER_REFUSED',
    content: `${order.restaurant.name} a refuse votre commande ${order.number}. Motif : ${order.refusalReason}. Vous serez rembourse(e).`,
    email: true,
    subject: `LaTchopLaLa - commande ${order.number} refusee`,
  });
});

export const orderCancelled = safe('orderCancelled', async (orderId, { wasPaid } = {}) => {
  const order = await loadOrder(orderId);
  if (!order) return;
  if (wasPaid) {
    await notify(order.restaurant.ownerId, {
      type: 'ORDER_CANCELLED',
      content: `La commande ${order.number} a ete annulee par le client.`,
    });
  }
  await notify(order.clientId, {
    type: 'ORDER_CANCELLED',
    content: `Votre commande ${order.number} a ete annulee.${wasPaid && order.paymentMethod === 'ONLINE' ? ' Le remboursement est en cours.' : ''}`,
  });
});

export const orderRefunded = safe('orderRefunded', async (orderId, amount) => {
  const order = await loadOrder(orderId);
  if (!order) return;
  await notify(order.clientId, {
    type: 'ORDER_REFUNDED',
    content: `La commande ${order.number} vous a ete remboursee (${fmt(amount)}).`,
    email: true,
  });
});

export const orderPreparing = safe('orderPreparing', async (orderId) => {
  const order = await loadOrder(orderId);
  if (!order) return;
  await notify(order.clientId, {
    type: 'ORDER_PREPARING',
    content: `Votre commande ${order.number} est en preparation.`,
  });
});

export const orderReady = safe('orderReady', async (orderId) => {
  const order = await loadOrder(orderId);
  if (!order) return;
  if (order.mode === 'PICKUP') {
    await notify(order.clientId, {
      type: 'ORDER_READY',
      content: `Votre commande ${order.number} est prete : vous pouvez la retirer chez ${order.restaurant.name}.`,
      email: true,
    });
    return;
  }
  await notify(order.clientId, {
    type: 'ORDER_READY',
    content: `Votre commande ${order.number} est prete et attend son livreur.`,
  });
  if (order.delivery?.courierId) {
    await notify(order.delivery.courierId, {
      type: 'DELIVERY_READY',
      content: `La commande ${order.number} est prete a etre recuperee chez ${order.restaurant.name}.`,
    });
  } else if (order.delivery) {
    await deliveryAvailable(order.delivery.id);
  }
});

// F-43 : seuls les livreurs disponibles de la zone du restaurant sont alertes.
export async function availableCourierIds(zone) {
  const couriers = await prisma.user.findMany({
    where: {
      role: 'COURIER',
      status: 'ACTIVE',
      isAvailable: true,
      ...(zone && { OR: [{ zone: null }, { zone: { equals: zone, mode: 'insensitive' } }] }),
    },
    select: { id: true },
  });
  return couriers.map((c) => c.id);
}

export const deliveryAvailable = safe('deliveryAvailable', async (deliveryId) => {
  const delivery = await prisma.delivery.findUnique({
    where: { id: deliveryId },
    include: { order: { include: { restaurant: { select: { name: true, deliveryZone: true } } } } },
  });
  if (!delivery || delivery.courierId) return;
  const ids = await availableCourierIds(delivery.order.restaurant.deliveryZone);
  await notifyMany(ids, {
    type: 'DELIVERY_AVAILABLE',
    content: `Nouvelle course disponible : commande ${delivery.order.number} chez ${delivery.order.restaurant.name}.`,
  });
});

export const deliveryAccepted = safe('deliveryAccepted', async (orderId) => {
  const order = await loadOrder(orderId);
  if (!order) return;
  await notify(order.clientId, {
    type: 'DELIVERY_ACCEPTED',
    content: `Un livreur a pris en charge la livraison de votre commande ${order.number}.`,
  });
  await notify(order.restaurant.ownerId, {
    type: 'DELIVERY_ACCEPTED',
    content: `Un livreur a accepte la course de la commande ${order.number}.`,
  });
});

// F-47 : depart en livraison, avec le code a 4 chiffres a communiquer au livreur (F-45).
export const orderOutForDelivery = safe('orderOutForDelivery', async (orderId) => {
  const order = await loadOrder(orderId);
  if (!order) return;
  const code = order.delivery?.confirmationCode;
  await notify(order.clientId, {
    type: 'ORDER_DELIVERING',
    content: `Votre commande ${order.number} est en route. Code de livraison : ${code}.`,
    email: true,
    subject: `LaTchopLaLa - commande ${order.number} en livraison`,
    emailText: [
      `Votre commande ${order.number} vient de quitter ${order.restaurant.name}.`,
      `Communiquez ce code a 4 chiffres au livreur a la remise : ${code}`,
    ].join('\n'),
  });
});

export const orderDelivered = safe('orderDelivered', async (orderId) => {
  const order = await loadOrder(orderId);
  if (!order) return;
  await notify(order.clientId, {
    type: 'ORDER_DELIVERED',
    content: `Votre commande ${order.number} a ete ${order.mode === 'PICKUP' ? 'retiree' : 'livree'}. Bon appetit ! Vous pouvez maintenant laisser un avis.`,
    email: true,
    subject: `LaTchopLaLa - commande ${order.number} livree`,
  });
  await notify(order.restaurant.ownerId, {
    type: 'ORDER_DELIVERED',
    content: `La commande ${order.number} a ete ${order.mode === 'PICKUP' ? 'retiree' : 'livree'}.`,
  });
});
