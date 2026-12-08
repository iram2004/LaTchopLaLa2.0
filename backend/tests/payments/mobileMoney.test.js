// Simulateur Orange Money / MTN MoMo : 6 scenarios x 2 operateurs, double paiement,
// double confirmation, validation du numero, scenarios interdits en production, expiration.
// Base en memoire : on execute le vrai code de service (aucun resultat simule).
import { jest } from '@jest/globals';

const env = {
  NODE_ENV: 'test',
  PAYMENT_MODE: 'MOCK',
  PAYMENT_PROVIDER: 'mock',
  PAYMENT_CURRENCY: 'XAF',
  PAYMENT_WEBHOOK_SECRET: 'test-webhook-secret',
  FRONTEND_URL: 'http://localhost:5173',
};

const db = { orders: new Map(), payments: new Map(), history: [] };
let seq = 0;

const matchStatus = (row, status) =>
  status === undefined ||
  (typeof status === 'string' ? row.status === status : status.in.includes(row.status));

const withOrder = (payment, include) => {
  if (!payment) return null;
  if (!include?.order) return { ...payment };
  const order = db.orders.get(payment.orderId);
  return { ...payment, order: { ...order, restaurant: { ownerId: 'owner-1' } } };
};

const prismaMock = {
  order: {
    findUnique: jest.fn(async ({ where }) => {
      const order = db.orders.get(where.id);
      return order ? { ...order } : null;
    }),
    updateMany: jest.fn(async ({ where, data }) => {
      const order = db.orders.get(where.id);
      if (!order || (where.status && order.status !== where.status)) return { count: 0 };
      Object.assign(order, data);
      return { count: 1 };
    }),
  },
  payment: {
    findUnique: jest.fn(async ({ where, include }) => {
      const payment = where.id
        ? db.payments.get(where.id)
        : [...db.payments.values()].find((p) => p.externalRef === where.externalRef);
      return withOrder(payment, include);
    }),
    findMany: jest.fn(async ({ where }) =>
      [...db.payments.values()]
        .filter((p) => p.orderId === where.orderId && matchStatus(p, where.status))
        .map((p) => ({ ...p })),
    ),
    count: jest.fn(
      async ({ where }) =>
        [...db.payments.values()].filter(
          (p) => p.orderId === where.orderId && matchStatus(p, where.status),
        ).length,
    ),
    create: jest.fn(async ({ data }) => {
      seq += 1;
      const payment = {
        id: `00000000-0000-4000-8000-${String(seq).padStart(12, '0')}`,
        refundedAmount: 0,
        failureReason: null,
        confirmedAt: null,
        createdAt: new Date(),
        ...data,
      };
      db.payments.set(payment.id, payment);
      return { ...payment };
    }),
    updateMany: jest.fn(async ({ where, data }) => {
      const payment = db.payments.get(where.id);
      if (!payment || !matchStatus(payment, where.status)) return { count: 0 };
      Object.assign(payment, data);
      return { count: 1 };
    }),
  },
  orderStatusHistory: { create: jest.fn(async ({ data }) => db.history.push(data)) },
};
prismaMock.$transaction = jest.fn((callback) => callback(prismaMock));

const eventsMock = { orderPaid: jest.fn(), orderPaymentFailed: jest.fn(), orderRefunded: jest.fn() };

jest.unstable_mockModule('../../src/core/prisma.js', () => ({ prisma: prismaMock }));
jest.unstable_mockModule('../../src/config/env.js', () => ({ env }));
jest.unstable_mockModule('../../src/modules/notifications/orderEvents.js', () => eventsMock);

const mm = await import('../../src/modules/payments/mobileMoney.service.js');
const { normalizeCameroonPhone, getMobileMoneyGateway } = await import(
  '../../src/modules/payments/providers/mobileMoney.js'
);
const { mobileMoneyPaymentSchema } = await import('../../src/modules/payments/schemas.js');

const CLIENT = { id: 'client-1', role: 'CLIENT' };
const OTHER = { id: 'client-2', role: 'CLIENT' };
const PHONES = { orange: '690000001', mtn: '670000001' };
let orderSeq = 0;

function newOrder(overrides = {}) {
  orderSeq += 1;
  const order = {
    id: `10000000-0000-4000-8000-${String(orderSeq).padStart(12, '0')}`,
    number: `CMD-${orderSeq}`,
    clientId: CLIENT.id,
    status: 'PENDING_PAYMENT',
    paymentMethod: 'MOBILE_MONEY',
    total: 4500,
    ...overrides,
  };
  db.orders.set(order.id, order);
  return order;
}

beforeEach(() => {
  jest.clearAllMocks();
  env.NODE_ENV = 'test';
  env.PAYMENT_MODE = 'MOCK';
});

const EXPECTED = {
  SUCCESS: { payment: 'SUCCEEDED', order: 'PAID', reason: null },
  FAILED: { payment: 'FAILED', order: 'PENDING_PAYMENT', reason: 'Transaction refusée par l’opérateur' },
  INSUFFICIENT_BALANCE: { payment: 'FAILED', order: 'PENDING_PAYMENT', reason: 'Solde insuffisant' },
  PENDING: { payment: 'PENDING', order: 'PENDING_PAYMENT', reason: null },
  EXPIRED: { payment: 'EXPIRED', order: 'PENDING_PAYMENT', reason: 'Délai de validation dépassé' },
  CANCELLED: {
    payment: 'CANCELLED',
    order: 'PENDING_PAYMENT',
    reason: 'Transaction annulée sur le téléphone',
  },
};

describe.each(['orange', 'mtn'])('operateur %s', (provider) => {
  it.each(Object.keys(EXPECTED))('scenario %s', async (scenario) => {
    const order = newOrder();
    const created = await mm.createMobileMoneyPayment(CLIENT, {
      orderId: order.id,
      provider,
      phoneNumber: `+237 ${PHONES[provider]}`,
      scenario,
    });
    expect(created).toMatchObject({
      status: 'PENDING',
      provider,
      amount: 4500, // montant de la commande, jamais celui du client
      currency: 'XAF',
      demoBanner: 'MODE DÉMONSTRATION — AUCUN ARGENT RÉEL N’EST TRANSFÉRÉ',
    });
    expect(created.transactionReference).toMatch(provider === 'orange' ? /^OM-/ : /^MOMO-/);
    expect(created.phoneNumber).not.toContain(PHONES[provider].slice(3, 7)); // numero masque

    const result = await mm.confirmMobileMoneyPayment(created.id, CLIENT);
    const expected = EXPECTED[scenario];
    expect(result.status).toBe(expected.payment);
    expect(result.failureReason).toBe(expected.reason);
    expect(db.orders.get(order.id).status).toBe(expected.order);
    if (scenario === 'SUCCESS') {
      expect(eventsMock.orderPaid).toHaveBeenCalledWith(order.id);
      expect(result.confirmedAt).toBeInstanceOf(Date);
    } else if (scenario === 'PENDING') {
      expect(result.pending).toBe(true);
      expect(eventsMock.orderPaymentFailed).not.toHaveBeenCalled();
    } else {
      expect(eventsMock.orderPaymentFailed).toHaveBeenCalledWith(order.id);
    }
  });
});

describe('protections', () => {
  const pay = (order, extra = {}) =>
    mm.createMobileMoneyPayment(CLIENT, {
      orderId: order.id,
      provider: 'orange',
      phoneNumber: PHONES.orange,
      ...extra,
    });

  it('refuse un deuxieme paiement en cours pour la meme commande', async () => {
    const order = newOrder();
    await pay(order);
    await expect(pay(order)).rejects.toMatchObject({ status: 409 });
  });

  it('refuse de payer une commande deja payee', async () => {
    const order = newOrder();
    const first = await pay(order);
    await mm.confirmMobileMoneyPayment(first.id, CLIENT);
    await expect(pay(order)).rejects.toMatchObject({ status: 409 });
  });

  it('refuse une double confirmation sans rien modifier', async () => {
    const order = newOrder();
    const created = await pay(order);
    await mm.confirmMobileMoneyPayment(created.id, CLIENT);
    eventsMock.orderPaid.mockClear();
    await expect(mm.confirmMobileMoneyPayment(created.id, CLIENT)).rejects.toMatchObject({
      status: 409,
    });
    expect(eventsMock.orderPaid).not.toHaveBeenCalled();
    expect(db.history.filter((h) => h.orderId === order.id)).toHaveLength(1);
  });

  it('permet de reessayer apres un echec (commande restee payable)', async () => {
    const order = newOrder();
    const failed = await pay(order, { scenario: 'INSUFFICIENT_BALANCE' });
    await mm.confirmMobileMoneyPayment(failed.id, CLIENT);
    const retry = await pay(order, { scenario: 'SUCCESS' });
    await mm.confirmMobileMoneyPayment(retry.id, CLIENT);
    expect(db.orders.get(order.id).status).toBe('PAID');
  });

  it('annulation par le client avant validation', async () => {
    const order = newOrder();
    const created = await pay(order);
    const cancelled = await mm.cancelMobileMoneyPayment(created.id, CLIENT);
    expect(cancelled.status).toBe('CANCELLED');
    expect(db.orders.get(order.id).status).toBe('PENDING_PAYMENT');
    await expect(mm.confirmMobileMoneyPayment(created.id, CLIENT)).rejects.toMatchObject({
      status: 409,
    });
  });

  it('une demande non validee expire et libere la commande', async () => {
    const order = newOrder();
    const created = await pay(order, { scenario: 'PENDING' });
    db.payments.get(created.id).expiresAt = new Date(Date.now() - 1000);
    const status = await mm.getMobileMoneyPaymentStatus(created.id, CLIENT);
    expect(status.status).toBe('EXPIRED');
    await expect(pay(order)).resolves.toMatchObject({ status: 'PENDING' });
  });

  it('un autre client ne peut ni voir ni confirmer le paiement', async () => {
    const created = await pay(newOrder());
    await expect(mm.getMobileMoneyPayment(created.id, OTHER)).rejects.toMatchObject({
      status: 403,
    });
    await expect(mm.confirmMobileMoneyPayment(created.id, OTHER)).rejects.toMatchObject({
      status: 403,
    });
  });

  it('refuse un numero d un autre operateur', async () => {
    await expect(
      mm.createMobileMoneyPayment(CLIENT, {
        orderId: newOrder().id,
        provider: 'orange',
        phoneNumber: PHONES.mtn,
      }),
    ).rejects.toMatchObject({ status: 400, message: 'Ce numéro n’est pas un numéro Orange Money' });
  });

  it('refuse les scenarios en production', async () => {
    env.NODE_ENV = 'production';
    await expect(pay(newOrder(), { scenario: 'FAILED' })).rejects.toMatchObject({ status: 400 });
    expect(mm.paymentConfig()).toMatchObject({ scenariosEnabled: false, scenarios: [] });
  });

  it('mode LIVE : les passerelles reelles non configurees refusent proprement', async () => {
    env.PAYMENT_MODE = 'LIVE';
    await expect(pay(newOrder())).rejects.toMatchObject({ status: 503 });
    expect(getMobileMoneyGateway('mock', 'LIVE')).toBeNull();
    expect(mm.paymentConfig().demoBanner).toBeNull();
  });

  it('le schema refuse un champ pin et normalise les numeros', () => {
    const base = {
      orderId: '10000000-0000-4000-8000-000000000001',
      provider: 'mtn',
      phoneNumber: '670000001',
    };
    expect(mobileMoneyPaymentSchema.safeParse(base).success).toBe(true);
    expect(mobileMoneyPaymentSchema.safeParse({ ...base, pin: '1234' }).success).toBe(false);
    expect(normalizeCameroonPhone('+237 6 70 00 00 01')).toBe('670000001');
    expect(normalizeCameroonPhone('12345')).toBeNull();
  });
});
