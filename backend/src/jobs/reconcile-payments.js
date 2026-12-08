import cron from 'node-cron';
import { prisma } from '../core/prisma.js';
import { logger } from '../core/logger.js';
import { ORDER_STATUS, canTransition } from '../core/constants/orderStatus.js';
import { PAYMENT_STATUS } from '../core/constants/paymentStatus.js';
import { getPaymentProvider } from '../modules/payments/providers/index.js';
import * as orderEvents from '../modules/notifications/orderEvents.js';

const RECONCILE_AFTER_MS = 10 * 60 * 1000;
const SCHEDULE = '*/10 * * * *';

const SUCCESS_TOKENS = new Set(['SUCCEEDED', 'SUCCESS', 'REUSSI', 'RÉUSSI', 'RÉUSSIT']);
const FAILURE_TOKENS = new Set([
  'FAILED',
  'FAILURE',
  'ECHOUE',
  'ÉCHOUÉ',
  'ECHOUÉ',
  'ECHEC',
  'ÉCHEC',
]);

function normalizeProviderStatus(raw) {
  const status =
    typeof raw === 'string' ? raw : (raw?.status ?? raw?.statut ?? raw?.state ?? raw?.result);
  if (typeof status !== 'string') return 'PENDING';
  const token = status.trim().toUpperCase();
  if (SUCCESS_TOKENS.has(token)) return PAYMENT_STATUS.SUCCEEDED;
  if (FAILURE_TOKENS.has(token)) return PAYMENT_STATUS.FAILED;
  return 'PENDING';
}

export async function reconcilePendingPayments(now = new Date(), provider = getPaymentProvider()) {
  const threshold = new Date(now.getTime() - RECONCILE_AFTER_MS);
  const pending = await prisma.payment.findMany({
    where: {
      status: PAYMENT_STATUS.PENDING,
      createdAt: { lt: threshold },
      order: { status: ORDER_STATUS.PENDING_PAYMENT },
    },
    include: { order: true },
    orderBy: { createdAt: 'asc' },
  });

  logger.info({ count: pending.length }, 'F-32 reconciliation: scan paiements PENDING');

  let reconciled = 0;
  for (const payment of pending) {
    try {
      const providerResult = await provider.getStatus(payment.externalRef);
      const outcome = normalizeProviderStatus(providerResult);
      if (outcome === 'PENDING') continue;

      const applied = await applyPaymentOutcome(payment, outcome);
      if (applied) {
        reconciled += 1;
        if (outcome === PAYMENT_STATUS.SUCCEEDED) await orderEvents.orderPaid(payment.orderId);
        else await orderEvents.orderPaymentFailed(payment.orderId);
      }
    } catch (error) {
      logger.error(
        { err: error, paymentId: payment.id, externalRef: payment.externalRef },
        'F-32 reconciliation: erreur sur un paiement, poursuite',
      );
    }
  }

  logger.info({ scanned: pending.length, reconciled }, 'F-32 reconciliation: termine');
  return { scanned: pending.length, reconciled };
}

export async function applyPaymentOutcome(payment, outcome) {
  const succeeded = outcome === PAYMENT_STATUS.SUCCEEDED;
  const targetPaymentStatus = succeeded ? PAYMENT_STATUS.SUCCEEDED : PAYMENT_STATUS.FAILED;
  // Echec : la transaction est marquee echouee mais la commande reste payable (nouvel essai).
  const targetOrderStatus = succeeded ? ORDER_STATUS.PAID : null;

  return prisma.$transaction(async (tx) => {
    const paymentUpdate = await tx.payment.updateMany({
      where: { id: payment.id, status: PAYMENT_STATUS.PENDING },
      data: { status: targetPaymentStatus, lastWebhookAt: new Date() },
    });
    if (paymentUpdate.count !== 1) return false;
    if (!targetOrderStatus) return true;

    const order = await tx.order.findUnique({ where: { id: payment.orderId } });
    if (!order) throw new Error(`Commande introuvable pour le paiement ${payment.id}`);

    if (order.status !== targetOrderStatus && canTransition(order.status, targetOrderStatus)) {
      const orderUpdate = await tx.order.updateMany({
        where: { id: order.id, status: order.status },
        data: { status: targetOrderStatus },
      });
      if (orderUpdate.count === 1) {
        await tx.orderStatusHistory.create({
          data: { orderId: order.id, status: targetOrderStatus, actorId: null },
        });
      }
    } else if (order.status !== targetOrderStatus) {
      logger.warn(
        { orderId: order.id, from: order.status, to: targetOrderStatus },
        'F-32 reconciliation: transition de commande ignoree',
      );
    }

    return true;
  });
}

export function start() {
  cron.schedule(SCHEDULE, () => {
    reconcilePendingPayments().catch((error) =>
      logger.error({ err: error }, 'F-32 reconciliation: execution echouee'),
    );
  });
  logger.info({ schedule: SCHEDULE }, 'F-32 reconciliation job scheduled');
}
