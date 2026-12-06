// Logique metier du module "cart" : panier persistant lie au compte (F-20), un seul restaurant (F-21).
import { prisma } from '../../core/prisma.js';
import { badRequest, conflict, notFound } from '../../core/errors.js';
import { optionsKeyOf, resolveOptions, unitPriceOf } from './pricing.js';

const cartInclude = {
  restaurant: {
    select: {
      id: true,
      name: true,
      photo: true,
      deliveryFee: true,
      estimatedMins: true,
      isOpen: true,
      status: true,
    },
  },
  items: {
    orderBy: { createdAt: 'asc' },
    include: {
      dish: {
        select: {
          id: true,
          name: true,
          photo: true,
          price: true,
          available: true,
          hidden: true,
          options: true,
          category: { select: { restaurantId: true } },
        },
      },
    },
  },
};

// Mise en forme du panier avec prix recalcules et signalement des plats devenus indisponibles.
export function formatCart(cart) {
  if (!cart)
    return {
      id: null,
      restaurant: null,
      items: [],
      itemCount: 0,
      subtotal: 0,
      deliveryFee: 0,
      total: 0,
    };
  const items = cart.items.map((item) => {
    const byId = new Map(item.dish.options.map((o) => [o.id, o]));
    const options = item.optionIds.map((id) => byId.get(id)).filter(Boolean);
    const issues = [];
    if (!item.dish.available || item.dish.hidden) issues.push('Plat indisponible');
    if (options.length !== item.optionIds.length || options.some((o) => !o.available)) {
      issues.push('Option indisponible');
    }
    const unitPrice = item.dish.price + options.reduce((s, o) => s + o.priceDelta, 0);
    return {
      id: item.id,
      dishId: item.dishId,
      name: item.dish.name,
      photo: item.dish.photo,
      quantity: item.quantity,
      options: options.map(({ id, groupName, name, priceDelta }) => ({
        id,
        groupName,
        name,
        priceDelta,
      })),
      unitPrice,
      lineTotal: unitPrice * item.quantity,
      available: issues.length === 0,
      issues,
    };
  });
  const subtotal = items.reduce((s, i) => s + i.lineTotal, 0);
  const deliveryFee = cart.restaurant?.deliveryFee ?? 0;
  return {
    id: cart.id,
    restaurant: cart.restaurant,
    items,
    itemCount: items.reduce((s, i) => s + i.quantity, 0),
    subtotal,
    deliveryFee, // applique seulement en mode livraison (affiche avant validation, F-22)
    total: subtotal + deliveryFee,
    updatedAt: cart.updatedAt,
  };
}

export function createCartService({ database = prisma } = {}) {
  const loadCart = (userId, client = database) =>
    client.cart.findUnique({ where: { userId }, include: cartInclude });

  // Valide des lignes (plats commandables, options valides, un seul restaurant) et les fusionne.
  const resolveLines = async (lines, client = database) => {
    if (lines.length === 0) return { restaurantId: null, lines: [] };
    const dishIds = [...new Set(lines.map((l) => l.dishId))];
    const dishes = await client.dish.findMany({
      where: { id: { in: dishIds } },
      include: {
        options: true,
        category: {
          select: {
            restaurantId: true,
            restaurant: { select: { id: true, status: true, name: true } },
          },
        },
      },
    });
    const byId = new Map(dishes.map((d) => [d.id, d]));
    const restaurantIds = new Set();
    const merged = new Map();
    for (const l of lines) {
      const dish = byId.get(l.dishId);
      if (!dish) throw notFound('Plat introuvable');
      if (dish.hidden || !dish.available)
        throw badRequest(`Le plat "${dish.name}" n'est pas disponible`);
      if (dish.category.restaurant.status !== 'ACTIVE')
        throw badRequest('Ce restaurant ne prend pas de commande');
      restaurantIds.add(dish.category.restaurantId);
      const options = resolveOptions(dish, l.optionIds);
      unitPriceOf(dish, options);
      const optionsKey = optionsKeyOf(l.optionIds);
      const key = `${dish.id}|${optionsKey}`;
      const previous = merged.get(key);
      merged.set(key, {
        dishId: dish.id,
        optionIds: optionsKey ? optionsKey.split(',') : [],
        optionsKey,
        quantity: Math.min(99, (previous?.quantity ?? 0) + l.quantity),
      });
    }
    if (restaurantIds.size > 1) {
      throw badRequest('Un panier ne peut contenir que les plats d’un seul restaurant');
    }
    return { restaurantId: [...restaurantIds][0], lines: [...merged.values()] };
  };

  // F-21 : changer de restaurant exige une confirmation explicite (vidage du panier).
  const assertSameRestaurant = (cart, restaurantId, confirmReplace) => {
    if (
      cart &&
      cart.items.length > 0 &&
      cart.restaurantId &&
      cart.restaurantId !== restaurantId &&
      !confirmReplace
    ) {
      throw conflict(
        'Votre panier contient des plats d’un autre restaurant. Confirmez pour le vider.',
        {
          requiresConfirmation: true,
          currentRestaurant: cart.restaurant
            ? { id: cart.restaurant.id, name: cart.restaurant.name }
            : null,
        },
      );
    }
  };

  const writeCart = async (userId, restaurantId, lines) =>
    database.$transaction(async (tx) => {
      const cart = await tx.cart.upsert({
        where: { userId },
        create: { userId, restaurantId },
        update: { restaurantId },
      });
      await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
      if (lines.length > 0) {
        await tx.cartItem.createMany({ data: lines.map((l) => ({ ...l, cartId: cart.id })) });
      }
      return loadCart(userId, tx);
    });

  return {
    loadCart,
    resolveLines,

    async getCart(userId) {
      return formatCart(await loadCart(userId));
    },

    async replaceCart(userId, { items, confirmReplace }) {
      const { restaurantId, lines } = await resolveLines(items);
      const cart = await loadCart(userId);
      if (lines.length > 0) assertSameRestaurant(cart, restaurantId, confirmReplace);
      return formatCart(await writeCart(userId, restaurantId, lines));
    },

    async addItem(userId, { confirmReplace, ...line }) {
      const { restaurantId } = await resolveLines([line]);
      const cart = await loadCart(userId);
      assertSameRestaurant(cart, restaurantId, confirmReplace);
      const keep = cart && cart.restaurantId === restaurantId ? cart.items : [];
      const existing = keep.map((i) => ({
        dishId: i.dishId,
        quantity: i.quantity,
        optionIds: i.optionIds,
      }));
      const resolved = await resolveLines([...existing, line]);
      return formatCart(await writeCart(userId, resolved.restaurantId, resolved.lines));
    },

    async updateItem(userId, itemId, { quantity }) {
      const cart = await loadCart(userId);
      if (!cart || !cart.items.some((i) => i.id === itemId)) throw notFound('Article introuvable');
      await database.cartItem.update({ where: { id: itemId }, data: { quantity } });
      return formatCart(await loadCart(userId));
    },

    async removeItem(userId, itemId) {
      const cart = await loadCart(userId);
      if (!cart || !cart.items.some((i) => i.id === itemId)) throw notFound('Article introuvable');
      await database.cartItem.delete({ where: { id: itemId } });
      if (cart.items.length === 1) {
        await database.cart.update({ where: { id: cart.id }, data: { restaurantId: null } });
      }
      return formatCart(await loadCart(userId));
    },

    async clearCart(userId) {
      const cart = await database.cart.findUnique({ where: { userId } });
      if (cart) {
        await database.$transaction([
          database.cartItem.deleteMany({ where: { cartId: cart.id } }),
          database.cart.update({ where: { id: cart.id }, data: { restaurantId: null } }),
        ]);
      }
      return formatCart(null);
    },
  };
}

const cartService = createCartService();
export default cartService;
