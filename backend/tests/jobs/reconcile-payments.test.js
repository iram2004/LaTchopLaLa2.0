import { jest } from '@jest/globals';

const prismaMock = {
  payment: { findMany: jest.fn(), updateMany: jest.fn() },
  order: { findUnique: jest.fn(), updateMany: jest.fn() },
  orderStatusHistory: { create: jest.fn() },
};

beforeEach(() => {
  jest.clearAllMocks();
  prismaMock.$transaction = jest.fn((callback) => callback(prismaMock));
});

jest.unstable_mockModule('../../src/core/prisma.js', () => ({ prisma: prismaMock }));
jest.unstable_mockModule('../../src/core/logger.js', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));
jest.unstable_mockModule('../../src/modules/payments/providers/index.js', () => ({
  getPaymentProvider: () => ({ getStatus: jest.fn() }),
}));

const { reconcilePendingPayments } = await import('../../src/jobs/reconcile-payments.js');
const { ORDER_STATUS } = await import('../../src/core/constants/orderStatus.js');
const { PAYMENT_STATUS } = await import('../../src/core/constants/paymentStatus.js');

const order = { id: 'order-1', status: ORDER_STATUS.PENDING_PAYMENT, clientId: 'u1' };
const payment = {
  id: 'pay-1',
  orderId: order.id,
  externalRef: 'ref-1',
  status: PAYMENT_STATUS.PENDING,
  createdAt: new Date('2026-01-01T00:00:00Z'),
  order,
};

test('scans PENDING payments older than 10 minutes on PENDING_PAYMENT orders', async () => {
  prismaMock.payment.findMany.mockResolvedValue([]);
  const now = new Date('2026-01-01T00:30:00Z');

  await reconcilePendingPayments(now, { getStatus: jest.fn() });

  const where = prismaMock.payment.findMany.mock.calls[0][0].where;
  expect(where.status).toBe(PAYMENT_STATUS.PENDING);
  expect(where.createdAt.lt).toEqual(new Date('2026-01-01T00:20:00Z'));
  expect(where.order.status).toBe(ORDER_STATUS.PENDING_PAYMENT);
});

test('provider SUCCEEDED -> payment SUCCEEDED + order PAID + history', async () => {
  prismaMock.payment.findMany.mockResolvedValue([payment]);
  prismaMock.payment.updateMany.mockResolvedValue({ count: 1 });
  prismaMock.order.findUnique.mockResolvedValue(order);
  prismaMock.order.updateMany.mockResolvedValue({ count: 1 });
  const provider = { getStatus: jest.fn().mockResolvedValue({ status: 'SUCCEEDED' }) };

  const result = await reconcilePendingPayments(new Date(), provider);

  expect(provider.getStatus).toHaveBeenCalledWith('ref-1');
  expect(prismaMock.payment.updateMany).toHaveBeenCalledWith({
    where: { id: 'pay-1', status: PAYMENT_STATUS.PENDING },
    data: { status: PAYMENT_STATUS.SUCCEEDED, lastWebhookAt: expect.any(Date) },
  });
  expect(prismaMock.order.updateMany).toHaveBeenCalledWith({
    where: { id: order.id, status: ORDER_STATUS.PENDING_PAYMENT },
    data: { status: ORDER_STATUS.PAID },
  });
  expect(prismaMock.orderStatusHistory.create).toHaveBeenCalledWith({
    data: { orderId: order.id, status: ORDER_STATUS.PAID, actorId: null },
  });
  expect(result.reconciled).toBe(1);
});

test('provider FAILED -> payment FAILED, order stays PENDING_PAYMENT', async () => {
  prismaMock.payment.findMany.mockResolvedValue([payment]);
  prismaMock.payment.updateMany.mockResolvedValue({ count: 1 });
  prismaMock.order.findUnique.mockResolvedValue(order);
  prismaMock.order.updateMany.mockResolvedValue({ count: 1 });
  const provider = { getStatus: jest.fn().mockResolvedValue({ status: 'FAILED' }) };

  await reconcilePendingPayments(new Date(), provider);

  expect(prismaMock.payment.updateMany).toHaveBeenCalledWith(
    expect.objectContaining({ data: expect.objectContaining({ status: PAYMENT_STATUS.FAILED }) }),
  );
  expect(prismaMock.order.updateMany).not.toHaveBeenCalled();
});

test('provider PENDING -> no change', async () => {
  prismaMock.payment.findMany.mockResolvedValue([payment]);
  const provider = { getStatus: jest.fn().mockResolvedValue({ status: 'PENDING' }) };

  const result = await reconcilePendingPayments(new Date(), provider);

  expect(prismaMock.payment.updateMany).not.toHaveBeenCalled();
  expect(result.reconciled).toBe(0);
});

test('provider error on one payment does not abort the batch', async () => {
  const payment2 = { ...payment, id: 'pay-2', externalRef: 'ref-2' };
  prismaMock.payment.findMany.mockResolvedValue([payment, payment2]);
  prismaMock.payment.updateMany.mockResolvedValue({ count: 1 });
  prismaMock.order.findUnique.mockResolvedValue(order);
  prismaMock.order.updateMany.mockResolvedValue({ count: 1 });
  const provider = {
    getStatus: jest
      .fn()
      .mockRejectedValueOnce(new Error('agregateur down'))
      .mockResolvedValueOnce({ status: 'SUCCEEDED' }),
  };

  const result = await reconcilePendingPayments(new Date(), provider);

  expect(result.scanned).toBe(2);
  expect(result.reconciled).toBe(1);
});

test('idempotent: payment already moved (updateMany count 0) -> no order change', async () => {
  prismaMock.payment.findMany.mockResolvedValue([payment]);
  prismaMock.payment.updateMany.mockResolvedValue({ count: 0 });
  const provider = { getStatus: jest.fn().mockResolvedValue({ status: 'SUCCEEDED' }) };

  const result = await reconcilePendingPayments(new Date(), provider);

  expect(prismaMock.order.updateMany).not.toHaveBeenCalled();
  expect(result.reconciled).toBe(0);
});
