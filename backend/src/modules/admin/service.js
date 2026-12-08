// Logique metier du module "admin" (acces base via prisma depuis ../../core/prisma.js).
// Aucune autre logique ici ; aucun statut invente : on utilise les enums Prisma reels
// (Role, UserStatus, OrderStatus, PaymentStatus, DeliveryStatus, RestaurantStatus, PromoType)
// et les constantes de ../../core/constants/. On ne modifie aucun autre module.
import { prisma } from '../../core/prisma.js';
import { env } from '../../config/env.js';
import { badRequest, notFound, conflict } from '../../core/errors.js';
import { ROLES } from '../../core/constants/roles.js';
import { ORDER_STATUS, canTransition } from '../../core/constants/orderStatus.js';
import { PAYMENT_STATUS } from '../../core/constants/paymentStatus.js';
import { pageArgs, paginated, periodWhere } from '../../core/pagination.js';
import { getPaymentProvider } from '../payments/providers/index.js';
import { notify } from '../notifications/service.js';
import { syncOwnerRestaurants } from '../restaurants/publication.js';
import * as orderEvents from '../notifications/orderEvents.js';

// E-mail envoye au partenaire quand l'administration valide son compte (F-04).
export const ACCOUNT_VALIDATED_MESSAGE =
  'Félicitations, votre compte a été validé par l’administration';

// Roles d'un "partenaire" (F-04) : restaurateur ou livreur.
const PARTNER_ROLES = [ROLES.RESTAURATEUR, ROLES.COURIER];

// UserStatus reels (Prisma) : ACTIVE | PENDING | SUSPENDED. Rien d'autre.
const USER_STATUS_ACTIVE = 'ACTIVE';
const USER_STATUS_SUSPENDED = 'SUSPENDED';

// DeliveryStatus reels (Prisma) : AVAILABLE | ACCEPTED | PICKED_UP | DELIVERING | DELIVERED.
// Pas d'etat "assigne" : une course attribuee manuellement passe en ACCEPTED.
const DELIVERY_STATUS_AVAILABLE = 'AVAILABLE';
const DELIVERY_STATUS_ACCEPTED = 'ACCEPTED';
const DELIVERY_ASSIGNABLE = [DELIVERY_STATUS_AVAILABLE, DELIVERY_STATUS_ACCEPTED];

// PaymentStatus reels (Prisma) : INITIATED | PENDING | SUCCEEDED | FAILED | EXPIRED |
// PARTIALLY_REFUNDED | REFUNDED. Remboursement possible depuis SUCCEEDED / PARTIALLY_REFUNDED.
const REFUNDABLE_PAYMENT_STATUSES = [PAYMENT_STATUS.SUCCEEDED, PAYMENT_STATUS.PARTIALLY_REFUNDED];

// OrderStatus reels (Prisma). Une commande "payee" = au-dela de PENDING_PAYMENT.
const NON_PAID_ORDER_STATUSES = [ORDER_STATUS.PENDING_PAYMENT, ORDER_STATUS.PAYMENT_FAILED];
// Ensemble "commande payee" pour le chiffre d'affaires (F-55), tire des statuts reels.
const PAID_ORDER_STATUSES = [
  ORDER_STATUS.PAID,
  ORDER_STATUS.ACCEPTED,
  ORDER_STATUS.PREPARING,
  ORDER_STATUS.READY,
  ORDER_STATUS.DELIVERING,
  ORDER_STATUS.COLLECTED,
  ORDER_STATUS.DELIVERED,
  ORDER_STATUS.REFUNDED,
];

// F-56 : Complaint.status est une chaine OPEN | IN_PROGRESS | CLOSED (pas d'enum Prisma).
const COMPLAINT_STATUS = Object.freeze({
  OPEN: 'OPEN',
  IN_PROGRESS: 'IN_PROGRESS',
  CLOSED: 'CLOSED',
});
// Stricte : OPEN -> IN_PROGRESS -> CLOSED ; pas de saut, pas de retour, CLOSED terminal.
const COMPLAINT_TRANSITIONS = Object.freeze({
  [COMPLAINT_STATUS.OPEN]: [COMPLAINT_STATUS.IN_PROGRESS],
  [COMPLAINT_STATUS.IN_PROGRESS]: [COMPLAINT_STATUS.CLOSED],
  [COMPLAINT_STATUS.CLOSED]: [],
});

// --- Helpers internes -------------------------------------------------------

// Les notifications passent par le service central (base + SSE + e-mail, best-effort).

// Detecte la violation d'unicite Prisma (ex. code promo deja existant).
function isUniqueConstraintError(err) {
  return err && err.code === 'P2002';
}

// Detecte la violation de cle etrangere Prisma (suppression bloquee).
function isForeignKeyConstraintError(err) {
  return err && err.code === 'P2003';
}

// Ne jamais renvoyer de donnees sensibles (passwordHash) ni de secrets.
function sanitizeUser(user) {
  if (!user) return user;
  const safe = { ...user };
  delete safe.passwordHash;
  return safe;
}

// --- F-04 : validation d'un compte professionnel ---------------------------

export async function validatePartner(userId, actorId, { anyRole = false } = {}) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw notFound('Utilisateur introuvable');
  if (user.role === ROLES.ADMIN) throw badRequest('Un compte administrateur ne se gere pas ici');
  if (!anyRole && !PARTNER_ROLES.includes(user.role)) {
    throw badRequest('Seul un compte restaurateur ou livreur peut etre valide');
  }
  if (user.status === USER_STATUS_ACTIVE) {
    throw conflict('Ce compte est deja actif'); // on ne peut pas valider un compte deja actif
  }
  // Accepte PENDING -> ACTIVE (validation F-04) et SUSPENDED -> ACTIVE (reactivation).
  const updated = await prisma.user.update({
    where: { id: userId },
    data: { status: USER_STATUS_ACTIVE },
  });
  // Publication automatique : ses restaurants avec au moins un plat disponible deviennent visibles.
  if (user.role === ROLES.RESTAURATEUR) await syncOwnerRestaurants(prisma, user.id);
  await notify(user.id, {
    type: 'ACCOUNT_VALIDATED',
    content: ACCOUNT_VALIDATED_MESSAGE,
    email: user.email,
    subject: 'Félicitations, votre compte LaTchopLaLa a été validé',
    emailText: [
      `Bonjour ${user.name},`,
      '',
      `${ACCOUNT_VALIDATED_MESSAGE}.`,
      'Vous pouvez maintenant vous connecter et accéder à votre espace :',
      `${env.FRONTEND_URL.replace(/\/+$/, '')}/connexion`,
      '',
      'L’équipe LaTchopLaLa',
    ].join('\n'),
  });
  return { ...sanitizeUser(updated), actorId };
}

// --- F-52 : suspendre un compte professionnel ------------------------------

export async function suspendPartner(userId, actorId, { anyRole = false } = {}) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw notFound('Utilisateur introuvable');
  if (user.role === ROLES.ADMIN) throw badRequest('Un compte administrateur ne se gere pas ici');
  if (!anyRole && !PARTNER_ROLES.includes(user.role)) {
    throw badRequest('Seul un compte restaurateur ou livreur peut etre suspendu');
  }
  if (user.status === USER_STATUS_SUSPENDED) {
    throw conflict('Ce compte est deja suspendu');
  }
  const updated = await prisma.user.update({
    where: { id: userId },
    data: { status: USER_STATUS_SUSPENDED, isAvailable: false },
  });
  // Restaurateur suspendu : ses restaurants sont retires du catalogue.
  if (user.role === ROLES.RESTAURATEUR) await syncOwnerRestaurants(prisma, user.id);
  // Un compte suspendu ne peut plus se connecter : a imposer dans auth (module non modifie).
  await prisma.refreshToken.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  await notify(user.id, {
    type: 'ACCOUNT_SUSPENDED',
    content: 'Votre compte a ete suspendu. Contactez l administration.',
    email: user.email,
    subject: 'LaTchopLaLa - compte suspendu',
  });
  return { ...sanitizeUser(updated), actorId };
}

// --- F-52 : suppressions physiques securisees ------------------------------

export async function deletePartner(userId, { anyRole = false } = {}) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw notFound('Utilisateur introuvable');
  if (user.role === ROLES.ADMIN)
    throw badRequest('Un compte administrateur ne se supprime pas ici');
  if (!anyRole && !PARTNER_ROLES.includes(user.role)) {
    throw badRequest('Seul un compte restaurateur ou livreur peut etre supprime ici');
  }
  try {
    await prisma.user.delete({ where: { id: userId } });
  } catch (err) {
    // FK restrict : commandes, avis, reclamations, restaurants, livraisons lies... bloquent.
    if (isForeignKeyConstraintError(err)) {
      throw conflict('Suppression impossible : ce compte a des donnees liees. Suspendez-le.');
    }
    throw err;
  }
  return { id: userId, deleted: true };
}

export async function deleteRestaurant(restaurantId) {
  const restaurant = await prisma.restaurant.findUnique({ where: { id: restaurantId } });
  if (!restaurant) throw notFound('Restaurant introuvable');
  // Refus explicite si des commandes ou avis referencent ce restaurant (FK restrict).
  const [orderCount, reviewCount] = await Promise.all([
    prisma.order.count({ where: { restaurantId } }),
    prisma.review.count({ where: { restaurantId } }),
  ]);
  if (orderCount > 0 || reviewCount > 0) {
    throw conflict('Suppression impossible : ce restaurant a des commandes ou avis. Suspendez-le.');
  }
  try {
    await prisma.restaurant.delete({ where: { id: restaurantId } }); // categories/plats : cascade
  } catch (err) {
    if (isForeignKeyConstraintError(err)) throw conflict('Suppression impossible : donnees liees.');
    throw err;
  }
  return { id: restaurantId, deleted: true };
}

export async function deleteReview(reviewId) {
  // Suppression d'avis + recalcul de la note moyenne du restaurant (F-51), en transaction.
  return prisma.$transaction(async (tx) => {
    const review = await tx.review.findUnique({ where: { id: reviewId } });
    if (!review) throw notFound('Avis introuvable');
    await tx.review.delete({ where: { id: reviewId } });
    const reviews = await tx.review.findMany({
      where: { restaurantId: review.restaurantId },
      select: { rating: true },
    });
    const ratingCount = reviews.length;
    const avgRating = ratingCount ? reviews.reduce((sum, r) => sum + r.rating, 0) / ratingCount : 0;
    await tx.restaurant.update({
      where: { id: review.restaurantId },
      data: { avgRating, ratingCount },
    });
    return {
      id: reviewId,
      deleted: true,
      restaurantId: review.restaurantId,
      avgRating,
      ratingCount,
    };
  });
}

// --- F-44 : attribuer / reattribuer manuellement une course ----------------

export async function assignDelivery(deliveryId, courierId, actorId) {
  const courier = await prisma.user.findUnique({ where: { id: courierId } });
  if (!courier) throw notFound('Livreur introuvable');
  if (courier.role !== ROLES.COURIER) throw badRequest('Cet utilisateur n est pas livreur');
  if (courier.status !== USER_STATUS_ACTIVE) throw conflict('Ce livreur n est pas actif');

  const delivery = await prisma.delivery.findUnique({ where: { id: deliveryId } });
  if (!delivery) throw notFound('Livraison introuvable');
  if (!DELIVERY_ASSIGNABLE.includes(delivery.status)) {
    // On ne reattribue pas une course deja enlevee / en cours / livree.
    throw conflict(`Course non attribuable dans l etat ${delivery.status}`);
  }

  const previousCourierId = delivery.courierId;

  // Coeur atomique : mise a jour conditionnelle du statut ; evite une course avec
  // une auto-acceptation livreur (F-43). On ne casse pas cette atomicite.
  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.delivery.updateMany({
      where: { id: deliveryId, status: { in: DELIVERY_ASSIGNABLE } },
      data: {
        courierId,
        status: DELIVERY_STATUS_ACCEPTED,
        acceptedAt: new Date(),
      },
    });
    if (result.count !== 1) throw conflict('Course non attribuable : etat modifie simultanement');
    return tx.delivery.findUnique({ where: { id: deliveryId } });
  });

  // Notifications best-effort APRES commit (hors transaction SQL ; n'annulent rien).
  await notify(courierId, {
    type: 'DELIVERY_ASSIGNED',
    content: `Une course vous a ete attribuee par l'administration (livraison ${deliveryId}).`,
  });
  if (previousCourierId && previousCourierId !== courierId) {
    await notify(previousCourierId, {
      type: 'DELIVERY_REASSIGNED',
      content: `Une course qui vous etait attribuee a ete reattribuee (livraison ${deliveryId}).`,
    });
  } else if (!previousCourierId) {
    await orderEvents.deliveryAccepted(delivery.orderId);
  }

  return { ...updated, actorId };
}

// --- F-33 : remboursement total ou partiel ---------------------------------

export async function refundPayment(paymentId, amount, actorId) {
  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    include: { order: true },
  });
  if (!payment) throw notFound('Paiement introuvable');

  // On ne peut pas rembourser une commande non payee / un paiement non reussi.
  if (!REFUNDABLE_PAYMENT_STATUSES.includes(payment.status)) {
    throw conflict(`Paiement non remboursable dans l etat ${payment.status}`);
  }
  const order = payment.order;
  if (!order) throw notFound('Commande liee introuvable');
  if (NON_PAID_ORDER_STATUSES.includes(order.status)) {
    throw conflict('On ne peut pas rembourser une commande non payee');
  }

  const remaining = payment.amount - payment.refundedAmount;
  if (remaining <= 0) throw conflict('Paiement deja totalement rembourse');
  const refundAmount = amount ?? remaining; // absent = total du reste du
  if (!Number.isInteger(refundAmount) || refundAmount <= 0) {
    throw badRequest('Montant de remboursement invalide');
  }
  if (refundAmount > remaining) {
    throw badRequest('Montant de remboursement superieur au reste du');
  }

  // Appel a l'agregateur via PaymentProvider (module payments NON modifie).
  // Reel : implementer refund() reellement dans les providers (F-33) ; Mock renvoie REFUNDED.
  // Le provider n'est PAS une transaction SQL : en cas d'echec, on n'ecrit rien en base.
  const provider = getPaymentProvider();
  try {
    await provider.refund(payment.externalRef, refundAmount);
  } catch (err) {
    throw badRequest(`Remboursement refuse par le prestataire : ${err.message}`);
  }

  const newRefundedAmount = payment.refundedAmount + refundAmount;
  const fullyRefunded = newRefundedAmount >= payment.amount;
  const newPaymentStatus = fullyRefunded
    ? PAYMENT_STATUS.REFUNDED
    : PAYMENT_STATUS.PARTIALLY_REFUNDED;

  return prisma
    .$transaction(async (tx) => {
      // Mise a jour conditionnelle atomique sur refundedAmount (anti double remboursement).
      const updatedPaymentCount = await tx.payment.updateMany({
        where: {
          id: paymentId,
          status: { in: REFUNDABLE_PAYMENT_STATUSES },
          refundedAmount: payment.refundedAmount,
        },
        data: { status: newPaymentStatus, refundedAmount: newRefundedAmount },
      });
      if (updatedPaymentCount.count !== 1) throw conflict('Paiement modifie simultanement');

      // Mise a jour de la commande liee selon les transitions autorisees (core/constants).
      // REFUNDED seulement depuis CANCELLED / REFUSED (ALLOWED_TRANSITIONS) ; remboursement
      // partiel => commande inchangee. AGENTS.md : "Passage Refusée/Annulée→Remboursée : demander".
      let updatedOrder = order;
      if (fullyRefunded && canTransition(order.status, ORDER_STATUS.REFUNDED)) {
        updatedOrder = await tx.order.update({
          where: { id: order.id },
          data: { status: ORDER_STATUS.REFUNDED },
        });
        await tx.orderStatusHistory.create({
          data: { orderId: order.id, status: ORDER_STATUS.REFUNDED, actorId },
        });
      }

      const updatedPayment = await tx.payment.findUnique({ where: { id: paymentId } });
      return { payment: updatedPayment, order: updatedOrder, refundedAmount: refundAmount };
    })
    .then(async (result) => {
      await orderEvents.orderRefunded(order.id, refundAmount);
      return result;
    });
}

// --- F-23 / F-53 : codes promotionnels (modele Prisma PromoCode) ------------

function assertPromoDates(startsAt, endsAt) {
  if (startsAt && endsAt && new Date(startsAt).getTime() >= new Date(endsAt).getTime()) {
    throw badRequest('startsAt doit etre anterieur a endsAt');
  }
}

export async function createPromoCode(data) {
  assertPromoDates(data.startsAt, data.endsAt);
  try {
    return await prisma.promoCode.create({
      data: {
        code: data.code.trim().toUpperCase(),
        type: data.type,
        value: data.value,
        startsAt: data.startsAt ? new Date(data.startsAt) : null,
        endsAt: data.endsAt ? new Date(data.endsAt) : null,
        usageLimit: data.usageLimit ?? null,
        active: data.active ?? true,
      },
    });
  } catch (err) {
    if (isUniqueConstraintError(err)) throw conflict('Ce code promo existe deja');
    throw err;
  }
}

export async function updatePromoCode(promoCodeId, data) {
  const existing = await prisma.promoCode.findUnique({ where: { id: promoCodeId } });
  if (!existing) throw notFound('Code promo introuvable');
  const startsAt =
    data.startsAt ?? (existing.startsAt ? existing.startsAt.toISOString() : undefined);
  const endsAt = data.endsAt ?? (existing.endsAt ? existing.endsAt.toISOString() : undefined);
  assertPromoDates(startsAt, endsAt);
  try {
    return await prisma.promoCode.update({
      where: { id: promoCodeId },
      data: {
        ...(data.code !== undefined ? { code: data.code.trim().toUpperCase() } : {}),
        ...(data.type !== undefined ? { type: data.type } : {}),
        ...(data.value !== undefined ? { value: data.value } : {}),
        ...(data.startsAt !== undefined ? { startsAt: new Date(data.startsAt) } : {}),
        ...(data.endsAt !== undefined ? { endsAt: new Date(data.endsAt) } : {}),
        ...(data.usageLimit !== undefined ? { usageLimit: data.usageLimit } : {}),
        ...(data.active !== undefined ? { active: data.active } : {}),
        // usedCount n'est jamais remis a zero ni modifie par l'admin.
      },
    });
  } catch (err) {
    if (isUniqueConstraintError(err)) throw conflict('Ce code promo existe deja');
    throw err;
  }
}

export async function deactivatePromoCode(promoCodeId) {
  const existing = await prisma.promoCode.findUnique({ where: { id: promoCodeId } });
  if (!existing) throw notFound('Code promo introuvable');
  return prisma.promoCode.update({ where: { id: promoCodeId }, data: { active: false } });
}

// --- F-55 : tableau de bord administrateur (3 indicateurs) ------------------

export async function getStats(period = {}) {
  const inPeriod = periodWhere(period);
  const [
    totalOrders,
    revenueAgg,
    refundAgg,
    activeCouriers,
    byStatus,
    usersByRole,
    pendingPartners,
    restaurantsByStatus,
    topRestaurants,
  ] = await Promise.all([
    // Nombre total de commandes (tous statuts) sur la periode.
    prisma.order.count({ where: inPeriod }),
    // Chiffre d'affaires global : somme des totaux des commandes payees...
    prisma.order.aggregate({
      _sum: { total: true },
      where: { ...inPeriod, status: { in: PAID_ORDER_STATUSES } },
    }),
    // ... net des remboursements (Payment.refundedAmount) sur ces commandes.
    prisma.payment.aggregate({
      _sum: { refundedAmount: true },
      where: { order: { ...inPeriod, status: { in: PAID_ORDER_STATUSES } } },
    }),
    // Nombre de livreurs actifs (role COURIER + status ACTIVE).
    prisma.user.count({ where: { role: ROLES.COURIER, status: USER_STATUS_ACTIVE } }),
    prisma.order.groupBy({ by: ['status'], where: inPeriod, _count: { _all: true } }),
    prisma.user.groupBy({ by: ['role'], _count: { _all: true } }),
    prisma.user.count({ where: { role: { in: PARTNER_ROLES }, status: 'PENDING' } }),
    prisma.restaurant.groupBy({ by: ['status'], _count: { _all: true } }),
    prisma.order.groupBy({
      by: ['restaurantId'],
      where: { ...inPeriod, status: { in: PAID_ORDER_STATUSES } },
      _sum: { total: true },
      _count: { _all: true },
      orderBy: { _sum: { total: 'desc' } },
      take: 5,
    }),
  ]);
  const names = new Map(
    (
      await prisma.restaurant.findMany({
        where: { id: { in: topRestaurants.map((t) => t.restaurantId) } },
        select: { id: true, name: true },
      })
    ).map((r) => [r.id, r.name]),
  );

  const grossRevenue = revenueAgg._sum.total ?? 0;
  const refundedAmount = refundAgg._sum.refundedAmount ?? 0;
  return {
    totalOrders,
    revenue: Math.max(0, grossRevenue - refundedAmount), // XAF entier, jamais negatif
    grossRevenue,
    refundedAmount,
    activeCouriers,
    period: { from: period.from ?? null, to: period.to ?? null },
    ordersByStatus: Object.fromEntries(byStatus.map((g) => [g.status, g._count._all])),
    usersByRole: Object.fromEntries(usersByRole.map((g) => [g.role, g._count._all])),
    pendingPartners,
    restaurantsByStatus: Object.fromEntries(
      restaurantsByStatus.map((g) => [g.status, g._count._all]),
    ),
    topRestaurants: topRestaurants.map((t) => ({
      restaurantId: t.restaurantId,
      name: names.get(t.restaurantId) ?? null,
      orders: t._count._all,
      revenue: t._sum.total ?? 0,
    })),
  };
}

// --- F-56 : traitement des reclamations ------------------------------------

export async function updateComplaintStatus(complaintId, status, actorId) {
  const complaint = await prisma.complaint.findUnique({ where: { id: complaintId } });
  if (!complaint) throw notFound('Reclamation introuvable');

  const current = complaint.status;
  const allowed = COMPLAINT_TRANSITIONS[current] ?? [];
  if (!allowed.includes(status)) {
    // Stricte OPEN -> IN_PROGRESS -> CLOSED ; pas de saut, pas de retour, CLOSED terminal.
    throw conflict(`Transition de reclamation invalide : ${current} -> ${status}`);
  }

  const updated = await prisma.complaint.update({
    where: { id: complaintId },
    data: { status },
  });
  return { ...updated, actorId };
}

// --- F-52 : listes et gestion de tous les comptes ---------------------------

const userListSelect = {
  id: true,
  name: true,
  email: true,
  phone: true,
  role: true,
  status: true,
  isAvailable: true,
  zone: true,
  createdAt: true,
};

export async function listUsers({ page = 1, size = 20, role, status, search } = {}) {
  const where = {
    ...(role && { role }),
    ...(status && { status }),
    ...(search && {
      OR: [
        { name: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
      ],
    }),
  };
  const [total, items] = await prisma.$transaction([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      ...pageArgs({ page, size }),
      select: userListSelect,
    }),
  ]);
  return paginated(items, total, { page, size });
}

// --- F-13 / F-52 : validation et suspension des restaurants -----------------

export async function setRestaurantStatus(restaurantId, status) {
  const restaurant = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
    include: { owner: { select: { id: true, email: true, status: true } } },
  });
  if (!restaurant) throw notFound('Restaurant introuvable');
  if (restaurant.status === status) throw conflict(`Ce restaurant est deja ${status}`);
  if (status === 'ACTIVE' && restaurant.owner.status !== USER_STATUS_ACTIVE) {
    throw conflict('Validez d abord le compte du restaurateur');
  }
  const updated = await prisma.restaurant.update({
    where: { id: restaurantId },
    data: { status, ...(status === 'SUSPENDED' && { isOpen: false }) },
  });
  await notify(restaurant.owner.id, {
    type: status === 'ACTIVE' ? 'RESTAURANT_VALIDATED' : 'RESTAURANT_SUSPENDED',
    content:
      status === 'ACTIVE'
        ? `Votre restaurant "${restaurant.name}" a ete valide : ouvrez-le pour recevoir des commandes.`
        : `Votre restaurant "${restaurant.name}" a ete suspendu par l administration.`,
    email: restaurant.owner.email,
  });
  return updated;
}

// --- F-53 / F-51 : listes codes promo et avis -------------------------------

export async function listPromoCodes({ page = 1, size = 20, active } = {}) {
  const where = active === undefined ? {} : { active };
  const [total, items] = await prisma.$transaction([
    prisma.promoCode.count({ where }),
    prisma.promoCode.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      ...pageArgs({ page, size }),
    }),
  ]);
  return paginated(items, total, { page, size });
}

export async function listReviews({ page = 1, size = 20, restaurantId } = {}) {
  const where = restaurantId ? { restaurantId } : {};
  const [total, items] = await prisma.$transaction([
    prisma.review.count({ where }),
    prisma.review.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      ...pageArgs({ page, size }),
      include: {
        client: { select: { id: true, name: true } },
        restaurant: { select: { id: true, name: true } },
        order: { select: { number: true } },
      },
    }),
  ]);
  return paginated(items, total, { page, size });
}

// --- F-55 : export Excel des commandes (tous les champs filtres) -------------

export async function ordersForExport({ status, restaurantId, from, to } = {}) {
  const orders = await prisma.order.findMany({
    where: {
      ...periodWhere({ from, to }),
      ...(status && { status: { in: status } }),
      ...(restaurantId && { restaurantId }),
    },
    orderBy: { createdAt: 'desc' },
    take: 50_000,
    include: {
      restaurant: { select: { name: true } },
      client: { select: { name: true, email: true, phone: true } },
      promoCode: { select: { code: true } },
      items: { select: { name: true, quantity: true, unitPrice: true } },
      delivery: { select: { status: true, courier: { select: { name: true } } } },
    },
  });
  return orders.map((o) => ({
    date: o.createdAt,
    number: o.number,
    status: o.status,
    mode: o.mode,
    paymentMethod: o.paymentMethod,
    restaurant: o.restaurant.name,
    client: o.client.name,
    clientEmail: o.client.email,
    clientPhone: o.client.phone,
    address: o.deliveryAddress ?? '',
    items: o.items.map((i) => `${i.quantity} x ${i.name} (${i.unitPrice})`).join(' ; '),
    subtotal: o.subtotal,
    deliveryFee: o.deliveryFee,
    discount: o.discount,
    promoCode: o.promoCode?.code ?? '',
    total: o.total,
    courier: o.delivery?.courier?.name ?? '',
    deliveryStatus: o.delivery?.status ?? '',
    refusalReason: o.refusalReason ?? '',
    note: o.note ?? '',
  }));
}
