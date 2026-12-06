// Logique metier du module "deliveries" (acces base via prisma depuis ../../core/prisma.js).
// F-43 : creation de la course a l'acceptation, alerte des livreurs disponibles de la zone,
//        attribution au premier livreur qui accepte (POST /deliveries/:id/accept, atomique).
// F-45 : mise a jour du statut par le livreur + validation par code a 4 chiffres.
// F-46 : suivi client d'une livraison.
// Aucun statut invente : on utilise l'enum Prisma reel DeliveryStatus + OrderStatus
// et les constantes de ../../core/constants/. Transitions verifiees cote serveur, dans une transaction SQL.
import crypto from 'node:crypto';
import { prisma } from '../../core/prisma.js';
import { ORDER_STATUS, canTransition } from '../../core/constants/orderStatus.js';
import { ROLES } from '../../core/constants/roles.js';
import { badRequest, conflict, forbidden, notFound } from '../../core/errors.js';
import { pageArgs, paginated } from '../../core/pagination.js';
import * as orderEvents from '../notifications/orderEvents.js';
import { DELIVERY_STATUS } from './schemas.js';

// UserStatus reels (Prisma) : ACTIVE | PENDING | SUSPENDED. "statut ACTIF" => ACTIVE.
const USER_STATUS_ACTIVE = 'ACTIVE';

// DeliveryStatus reels (Prisma) : AVAILABLE | ACCEPTED | PICKED_UP | DELIVERING | DELIVERED.
const D = DELIVERY_STATUS;

// Transitions strictes de livraison : aucune etape sautable, aucun retour, DELIVERED terminal.
const DELIVERY_TRANSITIONS = Object.freeze({
  [D.AVAILABLE]: [D.ACCEPTED],
  [D.ACCEPTED]: [D.PICKED_UP],
  [D.PICKED_UP]: [D.DELIVERING],
  [D.DELIVERING]: [D.DELIVERED],
  [D.DELIVERED]: [],
});

// Courses attribuables (F-43) : pas de reattribution une fois recuperee / en cours / livree.
const DELIVERY_ASSIGNABLE = [D.AVAILABLE, D.ACCEPTED];

// F-45 : nombre maximal d'essais du code a 4 chiffres (regle decidee : 5).
export const MAX_CODE_ATTEMPTS = 5;

// Statuts de commande pendant lesquels une course peut etre proposee aux livreurs.
const OFFERABLE_ORDER_STATUSES = [
  ORDER_STATUS.ACCEPTED,
  ORDER_STATUS.PREPARING,
  ORDER_STATUS.READY,
];

export const generateConfirmationCode = () => String(crypto.randomInt(0, 10_000)).padStart(4, '0');

// Cree la course (code a 4 chiffres) quand la commande en livraison passe "Acceptee".
// A appeler DANS la transaction qui accepte la commande. Idempotent (une course par commande).
export async function createDeliveryForOrder(tx, orderId) {
  const existing = await tx.delivery.findUnique({ where: { orderId } });
  if (existing) return existing;
  return tx.delivery.create({
    data: { orderId, status: D.AVAILABLE, confirmationCode: generateConfirmationCode() },
  });
}

const zoneFilter = (zone) =>
  zone
    ? { OR: [{ deliveryZone: null }, { deliveryZone: { equals: zone, mode: 'insensitive' } }] }
    : {};

const deliveryListInclude = {
  order: {
    select: {
      id: true,
      number: true,
      status: true,
      mode: true,
      total: true,
      paymentMethod: true,
      deliveryAddress: true,
      note: true,
      client: { select: { name: true, phone: true } },
      restaurant: { select: { id: true, name: true, deliveryZone: true, photo: true } },
      address: { select: { latitude: true, longitude: true } },
    },
  },
};

// Le code n'est jamais expose au livreur (il doit l'obtenir du client).
const hideCode = ({ confirmationCode: _code, ...delivery }) => delivery;

async function loadCourier(courierId) {
  const courier = await prisma.user.findUnique({
    where: { id: courierId },
    select: { id: true, role: true, status: true, isAvailable: true, zone: true },
  });
  if (!courier || courier.role !== ROLES.COURIER) throw forbidden('Reserve aux livreurs');
  return courier;
}

// --- Disponibilite du livreur ----------------------------------------------

export async function setAvailability(courierId, isAvailable) {
  await loadCourier(courierId);
  const courier = await prisma.user.update({
    where: { id: courierId },
    data: { isAvailable },
    select: { id: true, isAvailable: true, zone: true },
  });
  return courier;
}

// --- F-43 : courses disponibles et acceptation (premier qui accepte) -------

export async function listAvailableDeliveries(courierId, { page = 1, size = 20 } = {}) {
  const courier = await loadCourier(courierId);
  const where = {
    status: D.AVAILABLE,
    courierId: null,
    order: { status: { in: OFFERABLE_ORDER_STATUSES }, restaurant: zoneFilter(courier.zone) },
  };
  const [total, items] = await prisma.$transaction([
    prisma.delivery.count({ where }),
    prisma.delivery.findMany({
      where,
      orderBy: { createdAt: 'asc' },
      ...pageArgs({ page, size }),
      include: deliveryListInclude,
    }),
  ]);
  return {
    ...paginated(items.map(hideCode), total, { page, size }),
    isAvailable: courier.isAvailable,
  };
}

export async function acceptDelivery(deliveryId, courierId) {
  const courier = await loadCourier(courierId);
  if (!courier.isAvailable) throw conflict('Passez en mode disponible pour accepter une course');

  const delivery = await prisma.$transaction(async (tx) => {
    const current = await tx.delivery.findUnique({
      where: { id: deliveryId },
      include: { order: { select: { status: true } } },
    });
    if (!current) throw notFound('Livraison introuvable');
    if (!OFFERABLE_ORDER_STATUSES.includes(current.order.status)) {
      throw conflict("Cette course n'est plus disponible");
    }
    // Mise a jour conditionnelle : un seul livreur peut gagner la course.
    const result = await tx.delivery.updateMany({
      where: { id: deliveryId, status: D.AVAILABLE, courierId: null },
      data: { courierId, status: D.ACCEPTED, acceptedAt: new Date() },
    });
    if (result.count !== 1) throw conflict('Course deja acceptee par un autre livreur');
    return tx.delivery.findUnique({ where: { id: deliveryId }, include: deliveryListInclude });
  });
  await orderEvents.deliveryAccepted(delivery.orderId);
  return hideCode(delivery);
}

export async function listMyDeliveries(courierId, { page = 1, size = 20, active } = {}) {
  const where = {
    courierId,
    ...(active !== undefined && {
      status: active ? { not: D.DELIVERED } : D.DELIVERED,
    }),
  };
  const [total, items] = await prisma.$transaction([
    prisma.delivery.count({ where }),
    prisma.delivery.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      ...pageArgs({ page, size }),
      include: deliveryListInclude,
    }),
  ]);
  return paginated(items.map(hideCode), total, { page, size });
}

// F-46 : position du livreur pendant la course.
export async function updateLocation(deliveryId, courierId, { lat, lng }) {
  const delivery = await prisma.delivery.findUnique({ where: { id: deliveryId } });
  if (!delivery) throw notFound('Livraison introuvable');
  assertAssignedCourier(delivery, courierId);
  if (delivery.status === D.DELIVERED) throw conflict('Livraison terminee');
  const updated = await prisma.delivery.update({
    where: { id: deliveryId },
    data: { courierLat: lat, courierLng: lng, locationAt: new Date() },
  });
  return hideCode(updated);
}

// Liste admin (F-44 : courses sans livreur a attribuer manuellement).
export async function listAllDeliveries({ page = 1, size = 20, status, unassigned } = {}) {
  const where = {
    ...(status && { status }),
    ...(unassigned && { courierId: null }),
  };
  const [total, items] = await prisma.$transaction([
    prisma.delivery.count({ where }),
    prisma.delivery.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      ...pageArgs({ page, size }),
      include: {
        ...deliveryListInclude,
        courier: { select: { id: true, name: true, phone: true } },
      },
    }),
  ]);
  return paginated(items.map(hideCode), total, { page, size });
}

// Admin : nouveau code apres epuisement des essais (le client le recoit par e-mail).
export async function resetConfirmationCode(deliveryId) {
  const delivery = await prisma.delivery.findUnique({ where: { id: deliveryId } });
  if (!delivery) throw notFound('Livraison introuvable');
  if (delivery.status === D.DELIVERED) throw conflict('Livraison terminee');
  await prisma.delivery.update({
    where: { id: deliveryId },
    data: { confirmationCode: generateConfirmationCode(), codeAttempts: 0 },
  });
  await orderEvents.orderOutForDelivery(delivery.orderId);
  return { id: deliveryId, codeAttempts: 0, reset: true };
}

export function canTransitionDelivery(from, to) {
  return (DELIVERY_TRANSITIONS[from] ?? []).includes(to);
}

function assertDeliveryTransition(from, to) {
  if (!canTransitionDelivery(from, to)) {
    throw conflict(`Transition de livraison interdite : ${from} -> ${to}`);
  }
}

// Le livreur doit etre assigne ET etre l'appelant.
function assertAssignedCourier(delivery, actorId) {
  if (!delivery.courierId) throw conflict('Livreur non assigné');
  if (delivery.courierId !== actorId) {
    throw forbidden('Vous ne pouvez modifier que vos propres livraisons');
  }
}

// Comparaison a temps constant du code a 4 chiffres.
function confirmationCodeMatches(expected, provided) {
  if (typeof expected !== 'string' || typeof provided !== 'string') return false;
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(provided, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

// --- F-43 : attribution automatique ------------------------------------------

// Secours (non expose) : attribue la course au premier livreur actif ET disponible.
// Le parcours normal est l'acceptation par le livreur (acceptDelivery) ou l'admin (F-44).
// Atomique : updateMany conditionnel evite qu'une course soit attribuee deux fois.
export async function assignCourier(deliveryId, { actorId = null } = {}) {
  return prisma.$transaction(async (tx) => {
    const delivery = await tx.delivery.findUnique({ where: { id: deliveryId } });
    if (!delivery) throw notFound('Livraison introuvable');
    if (delivery.courierId) throw conflict('Livreur déjà assigné');
    if (!DELIVERY_ASSIGNABLE.includes(delivery.status)) {
      throw conflict(`Course non attribuable dans l'etat ${delivery.status}`);
    }

    const courier = await tx.user.findFirst({
      where: { role: ROLES.COURIER, status: USER_STATUS_ACTIVE, isAvailable: true },
      orderBy: { createdAt: 'asc' },
    });
    if (!courier) throw conflict('Aucun livreur disponible');

    const result = await tx.delivery.updateMany({
      where: { id: delivery.id, courierId: null, status: { in: DELIVERY_ASSIGNABLE } },
      data: { courierId: courier.id, status: D.ACCEPTED, acceptedAt: new Date() },
    });
    if (result.count !== 1) throw conflict('Course non attribuable : etat modifie simultanement');

    const updated = await tx.delivery.findUnique({ where: { id: delivery.id } });
    return { delivery: updated, courier, assignedBy: actorId };
  });
}

// --- F-45 : mise a jour du statut par le livreur -----------------------------

// targetStatus canonique : PICKED_UP (RECUPEREE) ou DELIVERING (EN_COURS).
// Le statut final DELIVERED n'est PAS accepte ici : il exige le code (validateDelivery).
export async function updateDeliveryStatus(deliveryId, actorId, targetStatus) {
  if (targetStatus === D.DELIVERED) {
    throw conflict('Le statut LIVREE exige la validation par code : POST /deliveries/:id/valider');
  }
  const updated = await applyDeliveryStatus(deliveryId, actorId, targetStatus);
  // F-47 : e-mail "depart en livraison" avec le code a communiquer au livreur.
  if (targetStatus === D.PICKED_UP) await orderEvents.orderOutForDelivery(updated.orderId);
  return hideCode(updated);
}

async function applyDeliveryStatus(deliveryId, actorId, targetStatus) {
  return prisma.$transaction(async (tx) => {
    const delivery = await tx.delivery.findUnique({ where: { id: deliveryId } });
    if (!delivery) throw notFound('Livraison introuvable');
    assertAssignedCourier(delivery, actorId);
    assertDeliveryTransition(delivery.status, targetStatus);

    const data = { status: targetStatus };
    if (targetStatus === D.PICKED_UP) data.pickedUpAt = new Date();

    const result = await tx.delivery.updateMany({
      where: { id: delivery.id, status: delivery.status },
      data,
    });
    if (result.count !== 1) throw conflict('Livraison modifiee simultanement');

    // Enchainement strict de la commande : a la recuperation, READY -> DELIVERING.
    if (targetStatus === D.PICKED_UP) {
      await moveOrderToDelivering(tx, delivery.orderId, actorId);
    }

    return tx.delivery.findUnique({ where: { id: delivery.id } });
  });
}

async function moveOrderToDelivering(tx, orderId, actorId) {
  const order = await tx.order.findUnique({ where: { id: orderId } });
  if (!order) throw notFound('Commande introuvable');
  if (order.status === ORDER_STATUS.DELIVERING) return order; // idempotent
  if (!canTransition(order.status, ORDER_STATUS.DELIVERING)) {
    throw conflict(
      `Transition de commande interdite : ${order.status} -> ${ORDER_STATUS.DELIVERING}`,
    );
  }
  const result = await tx.order.updateMany({
    where: { id: order.id, status: order.status },
    data: { status: ORDER_STATUS.DELIVERING },
  });
  if (result.count !== 1) throw conflict('Commande modifiee simultanement');
  await tx.orderStatusHistory.create({
    data: { orderId: order.id, status: ORDER_STATUS.DELIVERING, actorId },
  });
  return tx.order.findUnique({ where: { id: order.id } });
}

// --- F-45 : validation de la livraison par code a 4 chiffres -----------------

export async function validateDelivery(
  deliveryId,
  actorId,
  confirmationCode,
  { cashCollected } = {},
) {
  const result = await prisma.$transaction(async (tx) => {
    const delivery = await tx.delivery.findUnique({
      where: { id: deliveryId },
      include: { order: true },
    });
    if (!delivery) throw notFound('Livraison introuvable');
    assertAssignedCourier(delivery, actorId);

    // Transition stricte : DELIVERING -> DELIVERED uniquement.
    assertDeliveryTransition(delivery.status, D.DELIVERED);

    if ((delivery.codeAttempts ?? 0) >= MAX_CODE_ATTEMPTS) {
      throw conflict(
        "Nombre maximal d'essais atteint : contactez l'administration pour un nouveau code",
      );
    }

    // Verification du code a 4 chiffres (message strict). L'essai rate est compte (5 maximum) :
    // la transaction est validee sans livrer, puis l'erreur est levee hors transaction.
    if (!confirmationCodeMatches(delivery.confirmationCode, confirmationCode)) {
      const attempts = (delivery.codeAttempts ?? 0) + 1;
      await tx.delivery.update({ where: { id: delivery.id }, data: { codeAttempts: attempts } });
      return { invalidCode: true, remainingAttempts: Math.max(0, MAX_CODE_ATTEMPTS - attempts) };
    }

    // F-35 : paiement a la livraison, le livreur confirme l'encaissement.
    const cash = delivery.order?.paymentMethod === 'CASH';
    if (cash && !cashCollected) {
      throw badRequest("Confirmez l'encaissement en especes (cashCollected: true)");
    }

    // Transaction atomique : livraison LIVREE + commande LIVREE + historique + concurrence.
    const deliveryResult = await tx.delivery.updateMany({
      where: { id: delivery.id, status: D.DELIVERING },
      data: { status: D.DELIVERED, deliveredAt: new Date() },
    });
    if (deliveryResult.count !== 1) throw conflict('Livraison modifiee simultanement');

    const order = delivery.order;
    if (!order) throw notFound('Commande introuvable');
    // Transition stricte de commande : DELIVERING -> DELIVERED (aucune etape sautable).
    if (!canTransition(order.status, ORDER_STATUS.DELIVERED)) {
      throw conflict(
        `Transition de commande interdite : ${order.status} -> ${ORDER_STATUS.DELIVERED}`,
      );
    }
    const orderResult = await tx.order.updateMany({
      where: { id: order.id, status: order.status },
      data: { status: ORDER_STATUS.DELIVERED },
    });
    if (orderResult.count !== 1) throw conflict('Commande modifiee simultanement');
    await tx.orderStatusHistory.create({
      data: { orderId: order.id, status: ORDER_STATUS.DELIVERED, actorId },
    });

    if (cash) {
      await tx.payment.updateMany({
        where: { orderId: order.id, provider: 'cash', status: 'PENDING' },
        data: { status: 'SUCCEEDED' },
      });
    }

    const updatedDelivery = await tx.delivery.findUnique({ where: { id: delivery.id } });
    const updatedOrder = await tx.order.findUnique({ where: { id: order.id } });
    return { delivery: hideCode(updatedDelivery), order: updatedOrder };
  });

  if (result.invalidCode) {
    throw badRequest('Code de confirmation invalide', {
      remainingAttempts: result.remainingAttempts,
    });
  }
  await orderEvents.orderDelivered(result.order.id);
  return result;
}

// --- F-46 : suivi ------------------------------------------------------------

// Client (proprietaire de la commande) / livreur assigne / admin uniquement.
export async function getDeliveryTracking(deliveryId, user) {
  const delivery = await prisma.delivery.findUnique({
    where: { id: deliveryId },
    include: {
      courier: { select: { id: true, name: true, phone: true } },
      order: {
        include: { statusHistory: { orderBy: { createdAt: 'asc' } } },
      },
    },
  });
  if (!delivery) throw notFound('Livraison introuvable');

  const order = delivery.order;
  const allowed =
    order.clientId === user.id || delivery.courierId === user.id || user.role === ROLES.ADMIN;
  if (!allowed) throw forbidden('Acces refuse');

  return {
    id: delivery.id,
    orderId: delivery.orderId,
    orderNumber: order.number,
    orderMode: order.mode,
    // statut en temps reel (polling cote client, ex. toutes les 5 s)
    status: delivery.status,
    statut: delivery.status, // alias FR de sortie
    orderStatus: order.status,
    courierId: delivery.courierId,
    courier: delivery.courier ?? null,
    // F-46 : derniere position connue du livreur
    courierLocation:
      delivery.courierLat !== null && delivery.courierLat !== undefined
        ? { lat: delivery.courierLat, lng: delivery.courierLng, at: delivery.locationAt }
        : null,
    // F-45 : le code n'est visible que par le client proprietaire (a donner au livreur)
    confirmationCode: order.clientId === user.id ? delivery.confirmationCode : undefined,
    codeAttempts: delivery.codeAttempts,
    acceptedAt: delivery.acceptedAt,
    pickedUpAt: delivery.pickedUpAt,
    deliveredAt: delivery.deliveredAt,
    updatedAt: delivery.updatedAt,
    // historique des statuts de la commande (F-46)
    statusHistory: order.statusHistory,
  };
}
