// Tests du module orders : creation en transaction, prix recalcules, promo, annulation,
// traitement par le restaurateur (base mockee, services injectes).
import { jest } from '@jest/globals';
import { createOrdersService, generateOrderNumber } from '../../src/modules/orders/service.js';
import { createOrderSchema, updateStatusSchema } from '../../src/modules/orders/schemas.js';

const CLIENT = { id: 'client-1', role: 'CLIENT' };
const OWNER = { id: 'owner-1', role: 'RESTAURATEUR' };
const RESTAURANT = {
  id: 'resto-1',
  status: 'ACTIVE',
  isOpen: true,
  deliveryFee: 500,
  ownerId: 'owner-1',
};
const DISH = {
  id: 'dish-1',
  name: 'Ndole',
  price: 2500,
  hidden: false,
  available: true,
  category: { restaurantId: 'resto-1' },
  options: [{ id: 'opt-1', groupName: 'Taille', name: 'Grande', priceDelta: 500, available: true }],
};

function orderRow(overrides = {}) {
  return {
    id: 'order-1',
    number: 'LTL-20261206-ABC123',
    clientId: CLIENT.id,
    restaurantId: RESTAURANT.id,
    status: 'PAID',
    mode: 'DELIVERY',
    paymentMethod: 'ONLINE',
    review: null,
    items: [
      { id: 'i1', dishId: 'dish-1', name: 'Ndole', quantity: 2, unitPrice: 3000, options: [] },
    ],
    statusHistory: [],
    restaurant: { id: RESTAURANT.id, name: 'Chez Mama', ownerId: OWNER.id },
    delivery: null,
    ...overrides,
  };
}

function setup({ order = orderRow(), cartItems, settings = { cashOnDelivery: false } } = {}) {
  const tx = {
    restaurant: { findUnique: jest.fn().mockResolvedValue(RESTAURANT) },
    dish: { findMany: jest.fn().mockResolvedValue([DISH]) },
    address: { findFirst: jest.fn(), count: jest.fn(), create: jest.fn() },
    promoCode: { findUnique: jest.fn() },
    order: {
      create: jest.fn(async ({ data }) => ({ id: 'order-1', ...data })),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    orderStatusHistory: { create: jest.fn() },
    payment: { create: jest.fn(), updateMany: jest.fn() },
    delivery: {
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({ id: 'delivery-1' }),
    },
    cartItem: { deleteMany: jest.fn() },
    cart: { update: jest.fn() },
    $executeRaw: jest.fn().mockResolvedValue(1),
  };
  const database = {
    $transaction: jest.fn(async (arg) => (typeof arg === 'function' ? arg(tx) : Promise.all(arg))),
    order: {
      findUnique: jest.fn().mockResolvedValue(order),
      count: jest.fn().mockResolvedValue(0),
      findMany: jest.fn().mockResolvedValue([]),
    },
    restaurant: { findUnique: jest.fn().mockResolvedValue(RESTAURANT) },
    dish: { findMany: jest.fn().mockResolvedValue([DISH]) },
  };
  const cart = {
    loadCart: jest.fn().mockResolvedValue({
      id: 'cart-1',
      restaurantId: RESTAURANT.id,
      items: cartItems ?? [{ dishId: 'dish-1', quantity: 2, optionIds: ['opt-1'] }],
    }),
    replaceCart: jest.fn().mockResolvedValue({ items: [] }),
    getCart: jest.fn(),
  };
  const refund = jest.fn().mockResolvedValue({ refunded: true, amount: 6500 });
  const events = Object.fromEntries(
    [
      'orderPaid',
      'orderAccepted',
      'orderRefused',
      'orderCancelled',
      'orderPreparing',
      'orderReady',
      'orderDelivered',
      'deliveryAvailable',
    ].map((k) => [k, jest.fn()]),
  );
  const service = createOrdersService({
    database,
    cart,
    refund,
    settings: jest.fn().mockResolvedValue(settings),
    events,
  });
  return { service, tx, database, cart, refund, events };
}

describe('schemas', () => {
  it('exige une adresse en livraison et refuse tout prix envoye par le client', () => {
    expect(createOrderSchema.safeParse({ mode: 'DELIVERY' }).success).toBe(false);
    expect(createOrderSchema.safeParse({ mode: 'PICKUP' }).success).toBe(true);
    expect(createOrderSchema.safeParse({ mode: 'PICKUP', total: 1 }).success).toBe(false);
  });

  it('motif obligatoire pour un refus (F-41)', () => {
    expect(updateStatusSchema.safeParse({ status: 'REFUSED' }).success).toBe(false);
    expect(updateStatusSchema.safeParse({ status: 'REFUSED', reason: 'Rupture' }).success).toBe(
      true,
    );
    expect(updateStatusSchema.safeParse({ status: 'DELIVERED' }).success).toBe(false);
  });

  it('numero de commande au format LTL-AAAAMMJJ-XXXXXX', () => {
    expect(generateOrderNumber(new Date('2026-12-06T10:00:00Z'))).toMatch(
      /^LTL-20261206-[0-9A-F]{6}$/,
    );
  });
});

describe('createOrder (F-22, F-24)', () => {
  it('recalcule le total cote serveur avec options et frais du restaurant', async () => {
    const { service, tx } = setup();
    await service.createOrder(CLIENT, {
      mode: 'DELIVERY',
      address: { street: 'Rue 1', city: 'Douala' },
      paymentMethod: 'ONLINE',
    });
    const data = tx.order.create.mock.calls[0][0].data;
    expect(data.subtotal).toBe(6000); // (2500 + 500) x 2
    expect(data.deliveryFee).toBe(500);
    expect(data.total).toBe(6500);
    expect(data.status).toBe('PENDING_PAYMENT');
    expect(data.items.create[0]).toMatchObject({ unitPrice: 3000, name: 'Ndole', quantity: 2 });
    expect(data.deliveryAddress).toBe('Rue 1, Douala');
    expect(tx.cartItem.deleteMany).toHaveBeenCalled();
  });

  it('retrait sur place : pas de frais de livraison', async () => {
    const { service, tx } = setup();
    await service.createOrder(CLIENT, { mode: 'PICKUP', paymentMethod: 'ONLINE' });
    expect(tx.order.create.mock.calls[0][0].data).toMatchObject({ deliveryFee: 0, total: 6000 });
  });

  it('applique un code promo valide et le consomme atomiquement (F-23)', async () => {
    const { service, tx } = setup();
    tx.promoCode.findUnique.mockResolvedValue({
      id: 'p1',
      code: 'BIENVENUE',
      type: 'PERCENT',
      value: 10,
      active: true,
      usageLimit: 10,
      usedCount: 2,
    });
    await service.createOrder(CLIENT, {
      mode: 'PICKUP',
      promoCode: 'bienvenue',
      paymentMethod: 'ONLINE',
    });
    expect(tx.$executeRaw).toHaveBeenCalled();
    expect(tx.order.create.mock.calls[0][0].data).toMatchObject({ discount: 600, total: 5400 });
  });

  it('refuse un code promo expire avec un message explicite', async () => {
    const { service, tx } = setup();
    tx.promoCode.findUnique.mockResolvedValue({
      id: 'p1',
      type: 'FIXED',
      value: 500,
      active: true,
      endsAt: new Date('2020-01-01'),
      usedCount: 0,
      usageLimit: null,
    });
    await expect(
      service.createOrder(CLIENT, { mode: 'PICKUP', promoCode: 'OLD', paymentMethod: 'ONLINE' }),
    ).rejects.toMatchObject({ status: 400, message: 'Ce code promo a expire' });
  });

  it('refuse un plat indisponible et un panier vide', async () => {
    const { service, tx } = setup();
    tx.dish.findMany.mockResolvedValue([{ ...DISH, available: false }]);
    await expect(
      service.createOrder(CLIENT, { mode: 'PICKUP', paymentMethod: 'ONLINE' }),
    ).rejects.toMatchObject({
      status: 400,
    });
    const empty = setup({ cartItems: [] });
    await expect(
      empty.service.createOrder(CLIENT, { mode: 'PICKUP', paymentMethod: 'ONLINE' }),
    ).rejects.toMatchObject({ message: 'Votre panier est vide' });
  });

  it('paiement a la livraison refuse si non active, sinon commande Payee (F-35)', async () => {
    const off = setup();
    await expect(
      off.service.createOrder(CLIENT, { mode: 'PICKUP', paymentMethod: 'CASH' }),
    ).rejects.toMatchObject({
      status: 400,
    });
    const on = setup({ settings: { cashOnDelivery: true } });
    await on.service.createOrder(CLIENT, { mode: 'PICKUP', paymentMethod: 'CASH' });
    expect(on.tx.order.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: 'PAID' } }),
    );
    expect(on.tx.payment.create.mock.calls[0][0].data).toMatchObject({
      provider: 'cash',
      status: 'PENDING',
    });
    expect(on.events.orderPaid).toHaveBeenCalled();
  });
});

describe('cancelOrder (F-25)', () => {
  it('annule une commande payee et declenche le remboursement', async () => {
    const { service, tx, refund, events } = setup();
    const result = await service.cancelOrder('order-1', CLIENT);
    expect(tx.order.updateMany).toHaveBeenCalledWith({
      where: { id: 'order-1', status: 'PAID' },
      data: { status: 'CANCELLED' },
    });
    expect(refund).toHaveBeenCalledWith('order-1', CLIENT.id);
    expect(events.orderCancelled).toHaveBeenCalledWith('order-1', { wasPaid: true });
    expect(result.refund).toEqual({ refunded: true, amount: 6500 });
  });

  it('refuse apres acceptation et pour un autre client', async () => {
    const accepted = setup({ order: orderRow({ status: 'ACCEPTED' }) });
    await expect(accepted.service.cancelOrder('order-1', CLIENT)).rejects.toMatchObject({
      status: 409,
    });
    const other = setup();
    await expect(
      other.service.cancelOrder('order-1', { id: 'x', role: 'CLIENT' }),
    ).rejects.toMatchObject({
      status: 404,
    });
  });

  it('commande non payee : aucun remboursement', async () => {
    const { service, refund } = setup({ order: orderRow({ status: 'PENDING_PAYMENT' }) });
    await service.cancelOrder('order-1', CLIENT);
    expect(refund).not.toHaveBeenCalled();
  });
});

describe('updateStatus (F-41, F-42)', () => {
  it('acceptation : cree la course et alerte les livreurs', async () => {
    const { service, tx, events } = setup();
    await service.updateStatus('order-1', OWNER, { status: 'ACCEPTED' });
    expect(tx.delivery.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        orderId: 'order-1',
        status: 'AVAILABLE',
        confirmationCode: expect.stringMatching(/^\d{4}$/),
      }),
    });
    expect(events.orderAccepted).toHaveBeenCalledWith('order-1');
    expect(events.deliveryAvailable).toHaveBeenCalledWith('delivery-1');
  });

  it('refus : motif enregistre, client notifie, remboursement', async () => {
    const { service, tx, refund, events } = setup();
    await service.updateStatus('order-1', OWNER, { status: 'REFUSED', reason: 'Rupture de stock' });
    expect(tx.order.updateMany).toHaveBeenCalledWith({
      where: { id: 'order-1', status: 'PAID' },
      data: { status: 'REFUSED', refusalReason: 'Rupture de stock' },
    });
    expect(events.orderRefused).toHaveBeenCalled();
    expect(refund).toHaveBeenCalled();
  });

  it('aucune etape ne peut etre sautee', async () => {
    const { service } = setup();
    await expect(service.updateStatus('order-1', OWNER, { status: 'READY' })).rejects.toMatchObject(
      {
        status: 409,
      },
    );
  });

  it('un restaurateur ne traite que les commandes de ses restaurants', async () => {
    const { service } = setup();
    await expect(
      service.updateStatus(
        'order-1',
        { id: 'other-owner', role: 'RESTAURATEUR' },
        { status: 'ACCEPTED' },
      ),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('retrait sur place : Retiree puis Livree', async () => {
    const { service, tx, events } = setup({ order: orderRow({ status: 'READY', mode: 'PICKUP' }) });
    await service.updateStatus('order-1', OWNER, { status: 'COLLECTED' });
    expect(tx.orderStatusHistory.create).toHaveBeenCalledTimes(2);
    expect(events.orderDelivered).toHaveBeenCalled();
  });
});

describe('getOrder / listOrders', () => {
  it('le code de livraison n est visible que par le client', async () => {
    const order = orderRow({
      status: 'DELIVERING',
      delivery: {
        id: 'd1',
        courierId: 'courier-1',
        confirmationCode: '4321',
        status: 'DELIVERING',
      },
    });
    const { service } = setup({ order });
    expect((await service.getOrder('order-1', CLIENT)).delivery.confirmationCode).toBe('4321');
    expect((await service.getOrder('order-1', OWNER)).delivery.confirmationCode).toBeUndefined();
    expect(
      (await service.getOrder('order-1', { id: 'courier-1', role: 'COURIER' })).delivery
        .confirmationCode,
    ).toBeUndefined();
  });

  it('le restaurateur ne voit pas les commandes non payees', async () => {
    const { service } = setup({ order: orderRow({ status: 'PENDING_PAYMENT' }) });
    await expect(service.getOrder('order-1', OWNER)).rejects.toMatchObject({ status: 404 });
  });

  it('portee de la liste selon le role', async () => {
    const { service, database } = setup();
    await service.listOrders(CLIENT, {});
    expect(database.order.count.mock.calls[0][0].where.AND[0]).toEqual({ clientId: CLIENT.id });
    await service.listOrders(OWNER, {});
    expect(database.order.count.mock.calls[1][0].where.AND[0]).toEqual({
      restaurant: { ownerId: OWNER.id },
      status: { notIn: ['PENDING_PAYMENT', 'PAYMENT_FAILED'] },
    });
    await expect(service.listOrders({ id: 'c', role: 'COURIER' }, {})).rejects.toMatchObject({
      status: 403,
    });
  });
});

describe('reorder (F-50)', () => {
  it('signale les plats indisponibles et remplit le panier avec les autres', async () => {
    const order = orderRow({
      status: 'DELIVERED',
      items: [
        { dishId: 'dish-1', name: 'Ndole', quantity: 1, unitPrice: 2500, options: [] },
        { dishId: 'dish-2', name: 'Poisson', quantity: 1, unitPrice: 4000, options: [] },
      ],
    });
    const { service, cart } = setup({ order });
    const result = await service.reorder('order-1', CLIENT, {});
    expect(result.unavailable).toEqual([
      { dishId: 'dish-2', name: 'Poisson', reason: 'Plat indisponible' },
    ]);
    expect(cart.replaceCart).toHaveBeenCalledWith(CLIENT.id, {
      items: [{ dishId: 'dish-1', quantity: 1, optionIds: [] }],
      confirmReplace: undefined,
    });
  });
});
