import crypto from 'node:crypto';
import { prisma } from '../../core/prisma.js';
import { env } from '../../config/env.js';
import { ORDER_STATUS, canTransition } from '../../core/constants/orderStatus.js';
import { PAYMENT_STATUS } from '../../core/constants/paymentStatus.js';
import { badRequest, conflict, forbidden, notFound, unauthorized } from '../../core/errors.js';
import { logger } from '../../core/logger.js';
import { pageArgs, paginated, periodWhere } from '../../core/pagination.js';
import * as orderEvents from '../notifications/orderEvents.js';
import { sign } from './providers/mock.provider.js';
import { getPaymentProvider } from './providers/index.js';
import { webhookSchema } from './schemas.js';

const ACTIVE_PAYMENT_STATUSES = [PAYMENT_STATUS.INITIATED, PAYMENT_STATUS.PENDING];
const REFUNDABLE_PAYMENT_STATUSES = [PAYMENT_STATUS.SUCCEEDED, PAYMENT_STATUS.PARTIALLY_REFUNDED];

export async function initiatePayment(orderId, actorId) {
  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order) throw notFound('Commande introuvable');
  if (order.clientId !== actorId) throw forbidden('Vous ne pouvez pas payer cette commande');
  if (order.status !== ORDER_STATUS.PENDING_PAYMENT) {
    throw conflict(`Commande non payable dans l'etat ${order.status}`);
  }
  if (order.paymentMethod === 'CASH') {
    throw conflict('Cette commande est payable a la livraison');
  }

  const amount = order.total;
  if (!Number.isInteger(amount) || amount < 0) throw conflict('Montant de commande invalide');

  const currency = env.PAYMENT_CURRENCY;
  const reference = `LTP-${crypto.randomUUID()}`;

  const provider = getPaymentProvider();
  let providerResult = {};
  try {
    providerResult =
      (await provider.initiate({
        reference,
        amount,
        currency,
        returnUrl: `${env.FRONTEND_URL}/orders/${order.id}`,
      })) ?? {};
  } catch (error) {
    throw badRequest(`Initiation refusee par le prestataire : ${error.message}`);
  }

  const externalRef = providerResult.externalRef ?? reference;

  const payment = await prisma.$transaction(async (tx) =>
    tx.payment.create({
      data: {
        orderId: order.id,
        provider: env.PAYMENT_PROVIDER,
        externalRef,
        amount,
        currency,
        status: PAYMENT_STATUS.PENDING,
      },
    }),
  );

  return {
    paymentId: payment.id,
    externalRef: payment.externalRef,
    status: payment.status,
    amount: payment.amount,
    currency: payment.currency,
    redirectUrl:
      providerResult.redirectUrl ??
      `${env.FRONTEND_URL}/mock-payment?ref=${encodeURIComponent(payment.externalRef)}`,
  };
}

const FAILED_PAYMENT_STATUSES = [
  PAYMENT_STATUS.FAILED,
  PAYMENT_STATUS.EXPIRED,
  PAYMENT_STATUS.CANCELLED,
];

// F-31 puis F-40/F-47 : les notifications partent apres la validation de la transaction.
export async function processWebhook(rawBody, headers) {
  return settlePaymentEvent(parseWebhookEvent(rawBody, headers));
}

// Applique l'issue d'une transaction (webhook signe ou simulateur Mobile Money) puis notifie.
export async function settlePaymentEvent(event) {
  const result = await applyPaymentEvent(event);
  if (!result.alreadyProcessed && result.order) {
    if (result.order.status === ORDER_STATUS.PAID) await orderEvents.orderPaid(result.order.id);
    else if (FAILED_PAYMENT_STATUSES.includes(result.payment?.status)) {
      await orderEvents.orderPaymentFailed(result.order.id);
    }
  }
  return result;
}

function parseWebhookEvent(rawBody, headers) {
  const provider = getPaymentProvider();

  let payload;
  try {
    payload = provider.parseWebhook(rawBody, headers);
  } catch {
    throw unauthorized('Signature webhook invalide');
  }

  const parsed = webhookSchema.safeParse(payload);
  if (!parsed.success) {
    throw badRequest('Webhook invalide', parsed.error.flatten().fieldErrors);
  }
  return parsed.data;
}

// Decision projet : un echec, une expiration ou une annulation de la TRANSACTION laisse la
// commande "En attente de paiement" : le client peut reessayer (le job d'expiration annule
// ensuite les commandes jamais payees). Seul un succes fait passer la commande a "Payee".
async function applyPaymentEvent(event) {
  const succeeded = event.status === 'SUCCEEDED';
  const targetPaymentStatus = PAYMENT_STATUS[event.status] ?? PAYMENT_STATUS.FAILED;
  const targetOrderStatus = succeeded ? ORDER_STATUS.PAID : null;
  const settledAt = new Date();

  return prisma.$transaction(async (tx) => {
    const payment = await tx.payment.findUnique({
      where: { externalRef: event.externalRef },
      include: { order: true },
    });
    if (!payment) throw notFound('Paiement introuvable pour cette reference');

    if (
      payment.amount !== event.amount ||
      payment.currency.toUpperCase() !== event.currency.toUpperCase()
    ) {
      throw badRequest('Montant ou devise du webhook incoherent');
    }

    if (payment.status === targetPaymentStatus) {
      return { payment, order: payment.order, alreadyProcessed: true };
    }
    if (!ACTIVE_PAYMENT_STATUSES.includes(payment.status)) {
      throw conflict(`Paiement non modifiable dans l'etat ${payment.status}`);
    }

    const order = await tx.order.findUnique({ where: { id: payment.orderId } });
    if (!order) throw notFound('Commande introuvable');

    const paymentUpdate = await tx.payment.updateMany({
      where: { id: payment.id, status: { in: ACTIVE_PAYMENT_STATUSES } },
      data: {
        status: targetPaymentStatus,
        webhookPayload: event,
        lastWebhookAt: settledAt,
        ...(succeeded && { confirmedAt: settledAt }),
        ...(!succeeded && event.failureReason && { failureReason: event.failureReason }),
      },
    });
    if (paymentUpdate.count !== 1) {
      const current = await tx.payment.findUnique({ where: { id: payment.id } });
      if (current?.status === targetPaymentStatus) {
        return { payment: current, order, alreadyProcessed: true };
      }
      throw conflict('Paiement modifie simultanement');
    }

    let updatedOrder = order;
    if (targetOrderStatus && order.status !== targetOrderStatus) {
      if (!canTransition(order.status, targetOrderStatus)) {
        throw conflict(
          `Transition de commande interdite : ${order.status} -> ${targetOrderStatus}`,
        );
      }
      const orderUpdate = await tx.order.updateMany({
        where: { id: order.id, status: order.status },
        data: { status: targetOrderStatus },
      });
      if (orderUpdate.count !== 1) throw conflict('Commande modifiee simultanement');
      await tx.orderStatusHistory.create({
        data: { orderId: order.id, status: targetOrderStatus, actorId: null },
      });
      updatedOrder = await tx.order.findUnique({ where: { id: order.id } });
    }

    const updatedPayment = await tx.payment.findUnique({ where: { id: payment.id } });
    return { payment: updatedPayment, order: updatedOrder, alreadyProcessed: false };
  });
}

// --- Paiement simule (adaptateur mock) ----------------------------------------
// La fausse page de paiement du frontend ne connait pas le secret HMAC : cette route construit
// le webhook signe a sa place, puis suit EXACTEMENT le meme traitement que le vrai webhook.
export async function confirmMockPayment({ externalRef, status }, user) {
  if (env.PAYMENT_PROVIDER !== 'mock' || env.NODE_ENV === 'production') {
    throw forbidden('Paiement simule indisponible');
  }
  const payment = await prisma.payment.findUnique({
    where: { externalRef },
    include: { order: { select: { clientId: true } } },
  });
  if (!payment) throw notFound('Paiement introuvable');
  if (payment.order.clientId !== user.id) throw forbidden('Ce paiement ne vous appartient pas');
  const rawBody = Buffer.from(
    JSON.stringify({ externalRef, status, amount: payment.amount, currency: payment.currency }),
    'utf8',
  );
  return processWebhook(rawBody, { 'x-signature': sign(rawBody) });
}

// --- Remboursement automatique (F-25, F-41) ------------------------------------
// Rembourse integralement les paiements reussis d'une commande via PaymentProvider, puis passe
// la commande Annulee/Refusee -> Remboursee. En cas d'echec du prestataire, la commande reste
// Annulee/Refusee et l'admin peut relancer le remboursement (POST /admin/payments/:id/refund).
export async function refundOrder(orderId, actorId = null, provider = getPaymentProvider()) {
  const payments = await prisma.payment.findMany({
    where: { orderId, status: { in: REFUNDABLE_PAYMENT_STATUSES } },
  });
  let amount = 0;
  for (const payment of payments) {
    const remaining = payment.amount - payment.refundedAmount;
    if (remaining <= 0) continue;
    try {
      await provider.refund(payment.externalRef, remaining);
    } catch (error) {
      logger.error({ err: error, paymentId: payment.id }, 'Remboursement automatique refuse');
      return { refunded: false, amount, error: 'Remboursement refuse par le prestataire' };
    }
    const updated = await prisma.payment.updateMany({
      where: {
        id: payment.id,
        refundedAmount: payment.refundedAmount,
        status: { in: REFUNDABLE_PAYMENT_STATUSES },
      },
      data: { status: PAYMENT_STATUS.REFUNDED, refundedAmount: payment.amount },
    });
    if (updated.count === 1) amount += remaining;
  }
  if (amount === 0) return { refunded: false, amount: 0 };

  await prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { id: orderId } });
    if (!order || !canTransition(order.status, ORDER_STATUS.REFUNDED)) return;
    const moved = await tx.order.updateMany({
      where: { id: orderId, status: order.status },
      data: { status: ORDER_STATUS.REFUNDED },
    });
    if (moved.count === 1) {
      await tx.orderStatusHistory.create({
        data: { orderId, status: ORDER_STATUS.REFUNDED, actorId },
      });
    }
  });
  await orderEvents.orderRefunded(orderId, amount);
  return { refunded: true, amount };
}

// --- F-34 : historique des paiements et sommes dues par restaurant -------------

const restaurantScope = (user, restaurantId) => {
  if (user.role === 'ADMIN') return restaurantId ? { restaurantId } : {};
  return { restaurant: { ownerId: user.id }, ...(restaurantId && { restaurantId }) };
};

export async function listPayments(
  user,
  { page = 1, size = 20, status, restaurantId, from, to } = {},
) {
  const where = {
    ...periodWhere({ from, to }),
    ...(status && { status }),
    order: restaurantScope(user, restaurantId),
  };
  const [total, items] = await prisma.$transaction([
    prisma.payment.count({ where }),
    prisma.payment.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      ...pageArgs({ page, size }),
      select: {
        id: true,
        provider: true,
        externalRef: true,
        amount: true,
        refundedAmount: true,
        currency: true,
        status: true,
        createdAt: true,
        order: {
          select: {
            id: true,
            number: true,
            status: true,
            paymentMethod: true,
            restaurant: { select: { id: true, name: true } },
          },
        },
      },
    }),
  ]);
  return paginated(items, total, { page, size });
}

// Sommes dues : commandes livrees de la periode ; le restaurant percoit sous-total - remise,
// les frais de livraison restent a la plateforme (regle documentee dans docs/).
export async function getDues(user, { from, to, restaurantId } = {}) {
  const groups = await prisma.order.groupBy({
    by: ['restaurantId'],
    where: {
      status: ORDER_STATUS.DELIVERED,
      ...periodWhere({ from, to }),
      ...restaurantScope(user, restaurantId),
    },
    _count: { _all: true },
    _sum: { subtotal: true, discount: true, deliveryFee: true, total: true },
  });
  const restaurants = await prisma.restaurant.findMany({
    where: { id: { in: groups.map((g) => g.restaurantId) } },
    select: { id: true, name: true },
  });
  const names = new Map(restaurants.map((r) => [r.id, r.name]));
  const items = groups.map((g) => ({
    restaurantId: g.restaurantId,
    restaurantName: names.get(g.restaurantId) ?? null,
    deliveredOrders: g._count._all,
    subtotal: g._sum.subtotal ?? 0,
    discount: g._sum.discount ?? 0,
    deliveryFees: g._sum.deliveryFee ?? 0,
    collected: g._sum.total ?? 0,
    amountDue: (g._sum.subtotal ?? 0) - (g._sum.discount ?? 0),
  }));
  return {
    period: { from: from ?? null, to: to ?? null },
    items,
    totalDue: items.reduce((s, i) => s + i.amountDue, 0),
  };
}

export async function paymentsForExport(user, filters = {}) {
  const { items } = await listPayments(user, { ...filters, page: 1, size: 10_000 });
  return items.map((p) => ({
    date: p.createdAt,
    orderNumber: p.order.number,
    restaurant: p.order.restaurant.name,
    method: p.order.paymentMethod,
    provider: p.provider,
    reference: p.externalRef,
    amount: p.amount,
    refunded: p.refundedAmount,
    currency: p.currency,
    status: p.status,
  }));
}
