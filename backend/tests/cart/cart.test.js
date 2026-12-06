// Tests du module cart : pricing serveur, un seul restaurant par panier (F-20, F-21).
import { jest } from '@jest/globals';
import {
  assertPromoUsable,
  discountOf,
  optionsKeyOf,
  resolveOptions,
  unitPriceOf,
} from '../../src/modules/cart/pricing.js';
import { createCartService, formatCart } from '../../src/modules/cart/service.js';
import { putCartSchema } from '../../src/modules/cart/schemas.js';

const dish = (id, restaurantId, extra = {}) => ({
  id,
  name: `Plat ${id}`,
  price: 1000,
  hidden: false,
  available: true,
  options: [
    { id: 'o1', groupName: 'Supplements', name: 'Piment', priceDelta: 200, available: true },
  ],
  category: {
    restaurantId,
    restaurant: { id: restaurantId, status: 'ACTIVE', name: restaurantId },
  },
  ...extra,
});

function setup({ dishes = [dish('d1', 'r1')], cart = null } = {}) {
  const tx = {
    cart: {
      upsert: jest.fn().mockResolvedValue({ id: 'cart-1' }),
      findUnique: jest.fn().mockResolvedValue(null),
    },
    cartItem: { deleteMany: jest.fn(), createMany: jest.fn() },
  };
  const database = {
    dish: { findMany: jest.fn().mockResolvedValue(dishes) },
    cart: { findUnique: jest.fn().mockResolvedValue(cart) },
    $transaction: jest.fn(async (fn) => fn(tx)),
  };
  return { service: createCartService({ database }), database, tx };
}

describe('pricing', () => {
  it('prix unitaire = plat + options ; cle d options stable', () => {
    const d = dish('d1', 'r1');
    expect(unitPriceOf(d, resolveOptions(d, ['o1']))).toBe(1200);
    expect(optionsKeyOf(['b', 'a', 'b'])).toBe('a,b');
    expect(() => resolveOptions(d, ['inconnue'])).toThrow('Option indisponible');
  });

  it('remise jamais superieure au sous-total', () => {
    expect(discountOf({ type: 'PERCENT', value: 20 }, 1000)).toBe(200);
    expect(discountOf({ type: 'FIXED', value: 5000 }, 1000)).toBe(1000);
    expect(discountOf(null, 1000)).toBe(0);
  });

  it('code promo epuise ou desactive refuse explicitement', () => {
    expect(() => assertPromoUsable({ active: true, usageLimit: 1, usedCount: 1 })).toThrow(
      "Ce code promo a atteint sa limite d'utilisation",
    );
    expect(() => assertPromoUsable({ active: false })).toThrow('Code promo invalide ou desactive');
    expect(() => assertPromoUsable({ active: true, usageLimit: null, usedCount: 9 })).not.toThrow();
  });
});

describe('cart service', () => {
  it('quantite > 0 exigee par le schema', () => {
    expect(
      putCartSchema.safeParse({ items: [{ dishId: crypto.randomUUID(), quantity: 0 }] }).success,
    ).toBe(false);
  });

  it('refuse des plats de deux restaurants dans le meme panier', async () => {
    const { service } = setup({ dishes: [dish('d1', 'r1'), dish('d2', 'r2')] });
    await expect(
      service.replaceCart('u1', {
        items: [
          { dishId: 'd1', quantity: 1 },
          { dishId: 'd2', quantity: 1 },
        ],
      }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('409 avec demande de confirmation si le panier contient un autre restaurant', async () => {
    const existing = {
      id: 'cart-1',
      restaurantId: 'r2',
      restaurant: { id: 'r2', name: 'Autre' },
      items: [{ id: 'x' }],
    };
    const { service } = setup({ cart: existing });
    await expect(
      service.replaceCart('u1', { items: [{ dishId: 'd1', quantity: 1 }] }),
    ).rejects.toMatchObject({
      status: 409,
      details: { requiresConfirmation: true, currentRestaurant: { id: 'r2', name: 'Autre' } },
    });
  });

  it('avec confirmation : le panier est vide puis rempli, lignes identiques fusionnees', async () => {
    const existing = {
      id: 'cart-1',
      restaurantId: 'r2',
      restaurant: { id: 'r2' },
      items: [{ id: 'x' }],
    };
    const { service, tx } = setup({ cart: existing });
    await service.replaceCart('u1', {
      confirmReplace: true,
      items: [
        { dishId: 'd1', quantity: 1, optionIds: ['o1'] },
        { dishId: 'd1', quantity: 2, optionIds: ['o1'] },
      ],
    });
    expect(tx.cartItem.deleteMany).toHaveBeenCalled();
    expect(tx.cartItem.createMany).toHaveBeenCalledWith({
      data: [{ dishId: 'd1', optionIds: ['o1'], optionsKey: 'o1', quantity: 3, cartId: 'cart-1' }],
    });
  });

  it('refuse un plat masque', async () => {
    const { service } = setup({ dishes: [dish('d1', 'r1', { hidden: true })] });
    await expect(
      service.replaceCart('u1', { items: [{ dishId: 'd1', quantity: 1 }] }),
    ).rejects.toMatchObject({
      status: 400,
    });
  });

  it('formatCart recalcule les prix et signale les plats devenus indisponibles', () => {
    const cart = formatCart({
      id: 'c',
      restaurant: { deliveryFee: 300 },
      items: [
        { id: 'i1', dishId: 'd1', quantity: 2, optionIds: ['o1'], dish: { ...dish('d1', 'r1') } },
        {
          id: 'i2',
          dishId: 'd2',
          quantity: 1,
          optionIds: [],
          dish: { ...dish('d2', 'r1'), available: false },
        },
      ],
    });
    expect(cart.subtotal).toBe(2 * 1200 + 1000);
    expect(cart.total).toBe(cart.subtotal + 300);
    expect(cart.items[1]).toMatchObject({ available: false, issues: ['Plat indisponible'] });
  });
});
