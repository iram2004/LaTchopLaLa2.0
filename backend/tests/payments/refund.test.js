// Tests F-25 / F-41 : remboursement automatique ; paiement simule ; F-34 portee restaurateur.
import { jest } from '@jest/globals';

const tx = {
  order: { findUnique: jest.fn(), updateMany: jest.fn() },
  orderStatusHistory: { create: jest.fn() },
};
const prismaMock = {
  $transaction: jest.fn(async (arg) => (typeof arg === 'function' ? arg(tx) : Promise.all(arg))),
  payment: { findMany: jest.fn(), updateMany: jest.fn(), findUnique: jest.fn(), count: jest.fn() },
};
const eventsMock = {
  orderRefunded: jest.fn(),
  orderPaid: jest.fn(),
  orderPaymentFailed: jest.fn(),
};
jest.unstable_mockModule('../../src/core/prisma.js', () => ({ prisma: prismaMock }));
jest.unstable_mockModule('../../src/modules/notifications/orderEvents.js', () => eventsMock);

const service = await import('../../src/modules/payments/service.js');

beforeEach(() => jest.clearAllMocks());

describe('refundOrder', () => {
  const payment = {
    id: 'p1',
    externalRef: 'mock_1',
    amount: 6500,
    refundedAmount: 0,
    status: 'SUCCEEDED',
  };

  it('rembourse via le prestataire puis passe la commande Remboursee', async () => {
    const provider = { refund: jest.fn().mockResolvedValue({}) };
    prismaMock.payment.findMany.mockResolvedValue([payment]);
    prismaMock.payment.updateMany.mockResolvedValue({ count: 1 });
    tx.order.findUnique.mockResolvedValue({ id: 'o1', status: 'CANCELLED' });
    tx.order.updateMany.mockResolvedValue({ count: 1 });

    const result = await service.refundOrder('o1', 'u1', provider);

    expect(provider.refund).toHaveBeenCalledWith('mock_1', 6500);
    expect(prismaMock.payment.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: 'REFUNDED', refundedAmount: 6500 } }),
    );
    expect(tx.order.updateMany).toHaveBeenCalledWith({
      where: { id: 'o1', status: 'CANCELLED' },
      data: { status: 'REFUNDED' },
    });
    expect(eventsMock.orderRefunded).toHaveBeenCalledWith('o1', 6500);
    expect(result).toEqual({ refunded: true, amount: 6500 });
  });

  it('echec du prestataire : commande inchangee, pas d exception', async () => {
    const provider = { refund: jest.fn().mockRejectedValue(new Error('down')) };
    prismaMock.payment.findMany.mockResolvedValue([payment]);
    const result = await service.refundOrder('o1', 'u1', provider);
    expect(result.refunded).toBe(false);
    expect(tx.order.updateMany).not.toHaveBeenCalled();
  });

  it('aucun paiement reussi (ex. especes) : rien a rembourser', async () => {
    prismaMock.payment.findMany.mockResolvedValue([]);
    expect(await service.refundOrder('o1', 'u1', { refund: jest.fn() })).toEqual({
      refunded: false,
      amount: 0,
    });
  });
});

describe('confirmMockPayment', () => {
  it('refuse le paiement d un autre client', async () => {
    prismaMock.payment.findUnique.mockResolvedValue({
      externalRef: 'r',
      amount: 1,
      currency: 'XAF',
      order: { clientId: 'x' },
    });
    await expect(
      service.confirmMockPayment({ externalRef: 'r', status: 'SUCCEEDED' }, { id: 'me' }),
    ).rejects.toMatchObject({
      status: 403,
    });
  });
});

describe('listPayments (F-34)', () => {
  it('un restaurateur ne voit que les paiements de ses restaurants', async () => {
    prismaMock.payment.count.mockResolvedValue(0);
    prismaMock.payment.findMany.mockResolvedValue([]);
    await service.listPayments({ id: 'owner', role: 'RESTAURATEUR' }, { page: 1, size: 20 });
    expect(prismaMock.payment.count.mock.calls[0][0].where.order).toEqual({
      restaurant: { ownerId: 'owner' },
    });
  });
});
