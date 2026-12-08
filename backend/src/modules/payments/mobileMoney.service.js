// Paiement Mobile Money (Orange Money / MTN MoMo) : cycle complet
//   POST /payments              -> demande envoyee au telephone (statut PENDING)
//   POST /payments/:id/confirm  -> le client a valide sur son telephone : issue du scenario
//   POST /payments/:id/cancel   -> le client abandonne avant validation
//   GET  /payments/:id(/status) -> suivi (expiration automatique apres 5 min)
// Le montant vient TOUJOURS de la commande (jamais du client). Aucun PIN n'est demande ni stocke.
import { prisma } from '../../core/prisma.js';
import { env } from '../../config/env.js';
import { ORDER_STATUS } from '../../core/constants/orderStatus.js';
import { PAYMENT_STATUS } from '../../core/constants/paymentStatus.js';
import { AppError, badRequest, conflict, forbidden, notFound } from '../../core/errors.js';
import { logger } from '../../core/logger.js';
import { getMobileMoneyGateway, maskPhone } from './providers/mobileMoney.js';
import { settlePaymentEvent } from './service.js';

const ACTIVE = [PAYMENT_STATUS.INITIATED, PAYMENT_STATUS.PENDING];

// Les scenarios de test ne sont acceptes qu'en simulation, jamais en production.
export const scenariosEnabled = (config = env) =>
  config.PAYMENT_MODE === 'MOCK' && config.NODE_ENV !== 'production';

export function demoBanner(config = env) {
  return config.PAYMENT_MODE === 'MOCK'
    ? 'MODE DÉMONSTRATION — AUCUN ARGENT RÉEL N’EST TRANSFÉRÉ'
    : null;
}

function present(payment, order) {
  return {
    id: payment.id,
    orderId: payment.orderId,
    orderNumber: order?.number ?? payment.order?.number ?? null,
    orderStatus: order?.status ?? payment.order?.status ?? null,
    provider: payment.provider,
    transactionReference: payment.externalRef,
    phoneNumber: maskPhone(payment.phoneNumber),
    amount: payment.amount,
    currency: payment.currency,
    status: payment.status,
    failureReason: payment.failureReason ?? null,
    scenario: scenariosEnabled() ? (payment.scenario ?? null) : undefined,
    expiresAt: payment.expiresAt,
    confirmedAt: payment.confirmedAt ?? null,
    createdAt: payment.createdAt,
    mode: env.PAYMENT_MODE,
    demoBanner: demoBanner(),
  };
}

async function loadOwnedPayment(paymentId, user) {
  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    include: {
      order: {
        select: {
          id: true,
          number: true,
          status: true,
          clientId: true,
          restaurant: { select: { ownerId: true } },
        },
      },
    },
  });
  if (!payment) throw notFound('Paiement introuvable');
  const allowed =
    user.role === 'ADMIN' ||
    payment.order.clientId === user.id ||
    (user.role === 'RESTAURATEUR' && payment.order.restaurant?.ownerId === user.id);
  if (!allowed) throw forbidden('Ce paiement ne vous appartient pas');
  return payment;
}

// Une demande non validee a temps passe a EXPIRED (la commande reste payable).
async function expireIfNeeded(payment, now = new Date()) {
  if (!ACTIVE.includes(payment.status) || !payment.expiresAt || payment.expiresAt > now) {
    return payment;
  }
  await settlePaymentEvent({
    externalRef: payment.externalRef,
    status: 'EXPIRED',
    amount: payment.amount,
    currency: payment.currency,
    failureReason: 'Délai de validation dépassé',
  });
  return prisma.payment.findUnique({ where: { id: payment.id }, include: { order: true } });
}

export async function createMobileMoneyPayment(user, { orderId, provider, phoneNumber, scenario }) {
  if (scenario && !scenariosEnabled()) {
    throw badRequest('Les scénarios de test sont désactivés hors mode démonstration');
  }
  const gateway = getMobileMoneyGateway(provider, env.PAYMENT_MODE);
  if (!gateway) throw badRequest('Moyen de paiement indisponible');
  const phone = gateway.validatePhone(phoneNumber);
  if (!phone.ok) throw badRequest(phone.message, { phoneNumber: [phone.message] });

  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order) throw notFound('Commande introuvable');
  if (order.clientId !== user.id) throw forbidden('Vous ne pouvez pas payer cette commande');
  if (order.status !== ORDER_STATUS.PENDING_PAYMENT) {
    // Protection double paiement : une commande deja payee n'est plus payable.
    throw conflict(`Commande non payable dans l'etat ${order.status}`);
  }
  if (order.paymentMethod === 'CASH') throw conflict('Cette commande est payable a la livraison');
  if (!Number.isInteger(order.total) || order.total < 0) {
    throw conflict('Montant de commande invalide');
  }

  // Expire d'abord une eventuelle demande perimee, puis refuse une 2e demande en cours.
  const actives = await prisma.payment.findMany({
    where: { orderId, status: { in: ACTIVE } },
  });
  for (const active of actives) {
    const refreshed = await expireIfNeeded(active);
    if (ACTIVE.includes(refreshed.status)) {
      throw conflict('Un paiement est déjà en cours pour cette commande', {
        paymentId: refreshed.id,
      });
    }
  }

  let request;
  try {
    request = await gateway.requestPayment({ phone: phone.phone, amount: order.total });
  } catch (error) {
    logger.warn({ provider, errorCode: error.code }, 'Demande Mobile Money refusee');
    throw new AppError(503, 'GATEWAY_UNAVAILABLE', error.message);
  }

  const payment = await prisma.$transaction(async (tx) => {
    // Re-verification dans la transaction (deux clics simultanes).
    const concurrent = await tx.payment.count({ where: { orderId, status: { in: ACTIVE } } });
    if (concurrent > 0) throw conflict('Un paiement est déjà en cours pour cette commande');
    return tx.payment.create({
      data: {
        orderId,
        provider,
        externalRef: request.transactionReference,
        amount: order.total,
        currency: env.PAYMENT_CURRENCY,
        status: PAYMENT_STATUS.PENDING,
        phoneNumber: phone.phone,
        scenario: scenariosEnabled() ? (scenario ?? 'SUCCESS') : null,
        expiresAt: request.expiresAt,
      },
    });
  });

  return { ...present(payment, order), instructions: request.instructions };
}

export async function getMobileMoneyPayment(paymentId, user) {
  const payment = await expireIfNeeded(await loadOwnedPayment(paymentId, user));
  return present(payment);
}

export async function getMobileMoneyPaymentStatus(paymentId, user) {
  const { id, status, orderId, orderStatus, failureReason, transactionReference, expiresAt } =
    await getMobileMoneyPayment(paymentId, user);
  return { id, status, orderId, orderStatus, failureReason, transactionReference, expiresAt };
}

// Le client indique avoir valide la demande sur son telephone : l'operateur (simule) repond.
export async function confirmMobileMoneyPayment(paymentId, user) {
  let payment = await loadOwnedPayment(paymentId, user);
  if (payment.order.clientId !== user.id) throw forbidden('Seul le client peut confirmer');
  payment = await expireIfNeeded(payment);
  if (!ACTIVE.includes(payment.status)) {
    // Protection double confirmation : une transaction terminee ne se rejoue pas.
    throw conflict(`Paiement déjà traité (${payment.status})`, { status: payment.status });
  }

  const gateway = getMobileMoneyGateway(payment.provider, env.PAYMENT_MODE);
  if (!gateway) throw badRequest('Moyen de paiement indisponible');
  const outcome = await gateway.confirm(payment);
  if (outcome.status === 'PENDING') {
    // L'operateur n'a pas encore repondu : le client peut actualiser ou annuler.
    return { ...present(payment), pending: true };
  }

  await settlePaymentEvent({
    externalRef: payment.externalRef,
    status: outcome.status,
    amount: payment.amount,
    currency: payment.currency,
    ...(outcome.reason && { failureReason: outcome.reason }),
  });
  const updated = await prisma.payment.findUnique({
    where: { id: payment.id },
    include: { order: true },
  });
  return present(updated);
}

export async function cancelMobileMoneyPayment(paymentId, user) {
  let payment = await loadOwnedPayment(paymentId, user);
  if (payment.order.clientId !== user.id) throw forbidden('Seul le client peut annuler');
  payment = await expireIfNeeded(payment);
  if (!ACTIVE.includes(payment.status)) {
    throw conflict(`Paiement déjà traité (${payment.status})`, { status: payment.status });
  }
  await settlePaymentEvent({
    externalRef: payment.externalRef,
    status: 'CANCELLED',
    amount: payment.amount,
    currency: payment.currency,
    failureReason: 'Paiement annulé par le client',
  });
  const updated = await prisma.payment.findUnique({
    where: { id: payment.id },
    include: { order: true },
  });
  return present(updated);
}

export function paymentConfig() {
  return {
    mode: env.PAYMENT_MODE,
    demoBanner: demoBanner(),
    scenariosEnabled: scenariosEnabled(),
    scenarios: scenariosEnabled()
      ? ['SUCCESS', 'FAILED', 'INSUFFICIENT_BALANCE', 'PENDING', 'EXPIRED', 'CANCELLED']
      : [],
    providers: [
      { code: 'orange', label: 'Orange Money' },
      { code: 'mtn', label: 'MTN Mobile Money' },
    ],
  };
}
