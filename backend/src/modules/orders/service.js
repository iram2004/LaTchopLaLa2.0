// Logique metier du module "orders" : creation en transaction, consultation, annulation,
// traitement par le restaurateur, historique et recommande (F-22 a F-25, F-41, F-42, F-50).
// Transitions verifiees par canTransition (core/constants) ; prix toujours recalcules en base.
import crypto from 'node:crypto';
import { prisma } from '../../core/prisma.js';
import { ORDER_STATUS, canTransition } from '../../core/constants/orderStatus.js';
import { PAYMENT_STATUS } from '../../core/constants/paymentStatus.js';
import { badRequest, conflict, forbidden, notFound } from '../../core/errors.js';
import { pageArgs, paginated, periodWhere } from '../../core/pagination.js';
import cartService from '../cart/service.js';
import { assertPromoUsable, discountOf, resolveOptions, unitPriceOf } from '../cart/pricing.js';
import { createDeliveryForOrder } from '../deliveries/service.js';
import * as orderEvents from '../notifications/orderEvents.js';
import { refundOrder } from '../payments/service.js';
import { getSettings } from '../payments/settings.js';

const S = ORDER_STATUS;

// Le restaurateur n'est concerne que par les commandes payees (F-40).
const HIDDEN_FROM_RESTAURANT = [S.PENDING_PAYMENT, S.PAYMENT_FAILED];
const CANCELLABLE = [S.PENDING_PAYMENT, S.PAID]; // avant acceptation (F-25)

export const generateOrderNumber = (now = new Date()) => {
  const day = now.toISOString().slice(0, 10).replace(/-/g, '');
  const suffix = crypto.randomBytes(4).toString('hex').slice(0, 6).toUpperCase();
  return `LTL-${day}-${suffix}`;
};

const formatAddress = (a) => {
  const text = [a.street, a.district, a.city].filter(Boolean).join(', ');
  return a.label ? `${a.label} - ${text}` : text;
};

const orderDetailInclude = {
  restaurant: {
    select: {
      id: true,
      name: true,
      photo: true,
      ownerId: true,
      estimatedMins: true,
      deliveryZone: true,
    },
  },
  client: { select: { id: true, name: true, phone: true } },
  items: {
    orderBy: { createdAt: 'asc' },
    select: { id: true, dishId: true, name: true, quantity: true, unitPrice: true, options: true },
  },
  statusHistory: { orderBy: { createdAt: 'asc' }, select: { status: true, createdAt: true } },
  payments: {
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      provider: true,
      externalRef: true,
      amount: true,
      refundedAmount: true,
      status: true,
      createdAt: true,
    },
  },
  delivery: { include: { courier: { select: { id: true, name: true, phone: true } } } },
  review: { select: { id: true, rating: true, comment: true, createdAt: true } },
  promoCode: { select: { code: true } },
};

// Vue d'une commande selon l'appelant : le code de livraison n'est montre qu'au client.
function presentOrder(order, user) {
  const { restaurant, delivery, ...rest } = order;
  const isClient = order.clientId === user.id;
  return {
    ...rest,
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      photo: restaurant.photo,
      estimatedMins: restaurant.estimatedMins,
    },
    items: order.items.map((i) => ({ ...i, lineTotal: i.unitPrice * i.quantity })),
    delivery: delivery
      ? {
          id: delivery.id,
          status: delivery.status,
          courier: delivery.courier,
          confirmationCode: isClient ? delivery.confirmationCode : undefined,
          codeAttempts: delivery.codeAttempts,
          courierLocation:
            delivery.courierLat !== null && delivery.courierLat !== undefined
              ? { lat: delivery.courierLat, lng: delivery.courierLng, at: delivery.locationAt }
              : null,
          acceptedAt: delivery.acceptedAt,
          pickedUpAt: delivery.pickedUpAt,
          deliveredAt: delivery.deliveredAt,
        }
      : null,
    canCancel: isClient && CANCELLABLE.includes(order.status),
    canReview: isClient && order.status === S.DELIVERED && !order.review,
  };
}

function assertCanView(order, user) {
  const allowed =
    user.role === 'ADMIN' ||
    order.clientId === user.id ||
    (order.restaurant.ownerId === user.id && !HIDDEN_FROM_RESTAURANT.includes(order.status)) ||
    (order.delivery && order.delivery.courierId === user.id);
  if (!allowed) throw notFound('Commande introuvable');
}

async function moveStatus(tx, order, to, actorId, extra = {}) {
  if (!canTransition(order.status, to)) {
    throw conflict(`Transition interdite : ${order.status} -> ${to}`);
  }
  const moved = await tx.order.updateMany({
    where: { id: order.id, status: order.status },
    data: { status: to, ...extra },
  });
  if (moved.count !== 1) throw conflict('Commande modifiee simultanement, rechargez-la');
  await tx.orderStatusHistory.create({ data: { orderId: order.id, status: to, actorId } });
  return { ...order, status: to, ...extra };
}

export function createOrdersService({
  database = prisma,
  cart = cartService,
  refund = refundOrder,
  settings = getSettings,
  events = orderEvents,
} = {}) {
  const loadOrder = async (id) => {
    const order = await database.order.findUnique({ where: { id }, include: orderDetailInclude });
    if (!order) throw notFound('Commande introuvable');
    return order;
  };

  return {
    // F-24 : creation en transaction ; numero unique, prix figes, total recalcule cote serveur.
    async createOrder(user, input) {
      const userCart = await cart.loadCart(user.id);
      if (!userCart || userCart.items.length === 0) throw badRequest('Votre panier est vide');

      if (input.paymentMethod === 'CASH') {
        const { cashOnDelivery } = await settings();
        if (!cashOnDelivery) throw badRequest("Le paiement a la livraison n'est pas active");
      }

      const create = async () =>
        database.$transaction(async (tx) => {
          const restaurant = await tx.restaurant.findUnique({
            where: { id: userCart.restaurantId },
          });
          if (!restaurant || restaurant.status !== 'ACTIVE')
            throw badRequest('Ce restaurant ne prend pas de commande');
          if (!restaurant.isOpen) throw badRequest('Ce restaurant est actuellement ferme');

          // Prix relus en base dans la transaction (jamais ceux du client).
          const dishes = await tx.dish.findMany({
            where: { id: { in: userCart.items.map((i) => i.dishId) } },
            include: { options: true, category: { select: { restaurantId: true } } },
          });
          const byId = new Map(dishes.map((d) => [d.id, d]));
          const items = userCart.items.map((line) => {
            const dish = byId.get(line.dishId);
            if (!dish || dish.category.restaurantId !== restaurant.id)
              throw badRequest('Panier invalide : plat introuvable');
            if (dish.hidden || !dish.available)
              throw badRequest(`Le plat "${dish.name}" n'est plus disponible`);
            if (line.quantity <= 0) throw badRequest('Quantite invalide');
            const options = resolveOptions(dish, line.optionIds);
            return {
              dishId: dish.id,
              name: dish.name,
              quantity: line.quantity,
              unitPrice: unitPriceOf(dish, options),
              options: options.length
                ? options.map(({ id, groupName, name, priceDelta }) => ({
                    id,
                    groupName,
                    name,
                    priceDelta,
                  }))
                : undefined,
            };
          });
          const subtotal = items.reduce((s, i) => s + i.unitPrice * i.quantity, 0);

          // F-22 : adresse figee et frais de livraison du restaurant (regle decidee).
          let addressId = null;
          let deliveryAddress = null;
          if (input.mode === 'DELIVERY') {
            if (input.addressId) {
              const address = await tx.address.findFirst({
                where: { id: input.addressId, userId: user.id },
              });
              if (!address) throw badRequest('Adresse introuvable');
              addressId = address.id;
              deliveryAddress = formatAddress(address);
            } else {
              deliveryAddress = formatAddress(input.address);
              if (input.saveAddress) {
                const count = await tx.address.count({ where: { userId: user.id } });
                const saved = await tx.address.create({
                  data: { ...input.address, userId: user.id, isDefault: count === 0 },
                });
                addressId = saved.id;
              }
            }
          }
          const deliveryFee = input.mode === 'DELIVERY' ? restaurant.deliveryFee : 0;

          // F-23 : code promo verifie puis consomme atomiquement (limite d'usage respectee).
          let promo = null;
          if (input.promoCode) {
            promo = await tx.promoCode.findUnique({
              where: { code: input.promoCode.toUpperCase() },
            });
            assertPromoUsable(promo);
            const used =
              await tx.$executeRaw`UPDATE promo_codes SET used_count = used_count + 1, updated_at = NOW() WHERE id = ${promo.id}::uuid AND (usage_limit IS NULL OR used_count < usage_limit)`;
            if (used !== 1) throw badRequest("Ce code promo a atteint sa limite d'utilisation");
          }
          const discount = discountOf(promo, subtotal);
          const total = subtotal - discount + deliveryFee;
          if (total < 0) throw badRequest('Total invalide');

          const order = await tx.order.create({
            data: {
              number: generateOrderNumber(),
              clientId: user.id,
              restaurantId: restaurant.id,
              addressId,
              deliveryAddress,
              promoCodeId: promo?.id ?? null,
              mode: input.mode,
              paymentMethod: input.paymentMethod,
              status: S.PENDING_PAYMENT,
              note: input.note ?? null,
              subtotal,
              deliveryFee,
              discount,
              total,
              items: { create: items },
              statusHistory: { create: { status: S.PENDING_PAYMENT, actorId: user.id } },
            },
          });

          // F-35 : paiement a la livraison -> commande directement "Payee", encaissement a confirmer.
          if (input.paymentMethod === 'CASH') {
            await moveStatus(tx, order, S.PAID, user.id);
            await tx.payment.create({
              data: {
                orderId: order.id,
                provider: 'cash',
                externalRef: `CASH-${crypto.randomUUID()}`,
                amount: total,
                currency: 'XAF',
                status: PAYMENT_STATUS.PENDING,
              },
            });
          }

          await tx.cartItem.deleteMany({ where: { cartId: userCart.id } });
          await tx.cart.update({ where: { id: userCart.id }, data: { restaurantId: null } });
          return order;
        });

      let order;
      try {
        order = await create();
      } catch (error) {
        if (error?.code === 'P2002' && String(error.meta?.target).includes('number'))
          order = await create();
        else throw error;
      }
      if (input.paymentMethod === 'CASH') await events.orderPaid(order.id);
      return presentOrder(await loadOrder(order.id), user);
    },

    async getOrder(id, user) {
      const order = await loadOrder(id);
      assertCanView(order, user);
      return presentOrder(order, user);
    },

    async getHistory(id, user) {
      const order = await loadOrder(id);
      assertCanView(order, user);
      return {
        orderId: order.id,
        number: order.number,
        status: order.status,
        history: order.statusHistory,
      };
    },

    // Liste paginee : client = ses commandes ; restaurateur = celles de ses restaurants ; admin = tout.
    async listOrders(user, { page = 1, size = 20, status, restaurantId, search, from, to } = {}) {
      let scope;
      if (user.role === 'CLIENT') scope = { clientId: user.id };
      else if (user.role === 'RESTAURATEUR')
        scope = { restaurant: { ownerId: user.id }, status: { notIn: HIDDEN_FROM_RESTAURANT } };
      else if (user.role === 'ADMIN') scope = {};
      else throw forbidden('Consultez vos courses via /deliveries/mine');

      const where = {
        AND: [
          scope,
          periodWhere({ from, to }),
          status ? { status: { in: status } } : {},
          restaurantId ? { restaurantId } : {},
          search ? { number: { contains: search, mode: 'insensitive' } } : {},
        ],
      };
      const [total, items] = await database.$transaction([
        database.order.count({ where }),
        database.order.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          ...pageArgs({ page, size }),
          select: {
            id: true,
            number: true,
            status: true,
            mode: true,
            paymentMethod: true,
            subtotal: true,
            deliveryFee: true,
            discount: true,
            total: true,
            note: true,
            deliveryAddress: true,
            createdAt: true,
            updatedAt: true,
            restaurant: { select: { id: true, name: true, photo: true } },
            client: { select: { id: true, name: true, phone: true } },
            items: { select: { name: true, quantity: true, unitPrice: true, options: true } },
            delivery: { select: { id: true, status: true, courierId: true } },
            review: { select: { rating: true } },
          },
        }),
      ]);
      return paginated(items, total, { page, size });
    },

    // F-25 : annulation par le client avant acceptation ; remboursement automatique si payee.
    async cancelOrder(id, user) {
      const order = await loadOrder(id);
      if (user.role !== 'ADMIN' && order.clientId !== user.id)
        throw notFound('Commande introuvable');
      if (!CANCELLABLE.includes(order.status)) {
        throw conflict(
          'La commande ne peut plus etre annulee : le restaurant l’a deja prise en charge',
        );
      }
      const wasPaid = order.status === S.PAID;
      await database.$transaction(async (tx) => {
        await moveStatus(tx, order, S.CANCELLED, user.id);
        await tx.payment.updateMany({
          where: {
            orderId: order.id,
            status: { in: [PAYMENT_STATUS.INITIATED, PAYMENT_STATUS.PENDING] },
          },
          data: { status: PAYMENT_STATUS.EXPIRED },
        });
      });
      await events.orderCancelled(order.id, { wasPaid });
      const refundResult =
        wasPaid && order.paymentMethod === 'ONLINE' ? await refund(order.id, user.id) : null;
      return { ...presentOrder(await loadOrder(order.id), user), refund: refundResult };
    },

    // F-41 / F-42 : traitement par le restaurateur, dans l'ordre du cycle de vie.
    async updateStatus(id, user, { status, reason }) {
      const order = await loadOrder(id);
      const isOwner = order.restaurant.ownerId === user.id;
      if (user.role !== 'ADMIN' && !isOwner) throw notFound('Commande introuvable');
      if (status === S.COLLECTED && order.mode !== 'PICKUP') {
        throw badRequest('Le retrait sur place ne concerne que les commandes a emporter');
      }

      let deliveryId = null;
      await database.$transaction(async (tx) => {
        const extra = status === S.REFUSED ? { refusalReason: reason } : {};
        const moved = await moveStatus(tx, order, status, user.id, extra);
        if (status === S.ACCEPTED && order.mode === 'DELIVERY') {
          // Regle decidee : la course est creee et les livreurs alertes des l'acceptation.
          deliveryId = (await createDeliveryForOrder(tx, order.id)).id;
        }
        if (status === S.COLLECTED) {
          // Retrait sur place : la remise au client termine la commande (Retiree -> Livree).
          await moveStatus(tx, moved, S.DELIVERED, user.id);
          await tx.payment.updateMany({
            where: { orderId: order.id, provider: 'cash', status: PAYMENT_STATUS.PENDING },
            data: { status: PAYMENT_STATUS.SUCCEEDED },
          });
        }
        if (status === S.REFUSED) {
          await tx.payment.updateMany({
            where: { orderId: order.id, provider: 'cash', status: PAYMENT_STATUS.PENDING },
            data: { status: PAYMENT_STATUS.EXPIRED },
          });
        }
      });

      let refundResult = null;
      if (status === S.ACCEPTED) {
        await events.orderAccepted(order.id);
        if (deliveryId) await events.deliveryAvailable(deliveryId);
      } else if (status === S.REFUSED) {
        await events.orderRefused(order.id);
        if (order.paymentMethod === 'ONLINE') refundResult = await refund(order.id, user.id);
      } else if (status === S.PREPARING) {
        await events.orderPreparing(order.id);
      } else if (status === S.READY) {
        await events.orderReady(order.id);
      } else if (status === S.COLLECTED) {
        await events.orderDelivered(order.id);
      }
      return {
        ...presentOrder(await loadOrder(order.id), user),
        ...(refundResult && { refund: refundResult }),
      };
    },

    // F-50 : recommander a l'identique ; les plats ou options indisponibles sont signales.
    async reorder(id, user, { confirmReplace } = {}) {
      const order = await loadOrder(id);
      if (order.clientId !== user.id) throw notFound('Commande introuvable');
      const restaurant = await database.restaurant.findUnique({
        where: { id: order.restaurantId },
      });
      if (!restaurant || restaurant.status !== 'ACTIVE')
        throw badRequest("Ce restaurant n'est plus disponible");

      const dishes = await database.dish.findMany({
        where: { id: { in: order.items.map((i) => i.dishId) } },
        include: { options: true },
      });
      const byId = new Map(dishes.map((d) => [d.id, d]));
      const lines = [];
      const unavailable = [];
      for (const item of order.items) {
        const dish = byId.get(item.dishId);
        if (!dish || dish.hidden || !dish.available) {
          unavailable.push({ dishId: item.dishId, name: item.name, reason: 'Plat indisponible' });
          continue;
        }
        const optionIds = (item.options ?? []).map((o) => o.id);
        const validIds = optionIds.filter((oid) =>
          dish.options.some((o) => o.id === oid && o.available),
        );
        if (validIds.length !== optionIds.length) {
          unavailable.push({
            dishId: item.dishId,
            name: item.name,
            reason: 'Option(s) indisponible(s), plat ajoute sans elles',
          });
        }
        const priceChanged =
          unitPriceOf(
            dish,
            dish.options.filter((o) => validIds.includes(o.id)),
          ) !== item.unitPrice;
        if (priceChanged) {
          unavailable.push({
            dishId: item.dishId,
            name: item.name,
            reason: 'Prix modifie depuis la commande',
          });
        }
        lines.push({ dishId: dish.id, quantity: item.quantity, optionIds: validIds });
      }
      if (lines.length === 0) {
        return {
          cart: await cart.getCart(user.id),
          unavailable,
          message: 'Aucun plat de cette commande n’est disponible',
        };
      }
      const newCart = await cart.replaceCart(user.id, { items: lines, confirmReplace });
      return { cart: newCart, unavailable };
    },
  };
}

const ordersService = createOrdersService();
export default ordersService;
