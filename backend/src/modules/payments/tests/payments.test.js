import { jest } from '@jest/globals';

const prismaMock = {
  order: {
    findUnique: jest.fn(),
    updateMany: jest.fn(),
  },
  payment: {
    findUnique: jest.fn(),
    create: jest.fn(),
    updateMany: jest.fn(),
  },
  orderStatusHistory: {
    create: jest.fn(),
  },
};

const providerMock = {
  initiate: jest.fn(),
  parseWebhook: jest.fn(),
};

beforeEach(() => {
  jest.clearAllMocks();
  prismaMock.$transaction = jest.fn((callback) => callback(prismaMock));
});

jest.unstable_mockModule('../../../core/prisma.js', () => ({ prisma: prismaMock }));
jest.unstable_mockModule('../../../config/env.js', () => ({
  env: {
    PAYMENT_PROVIDER: 'mock',
    PAYMENT_CURRENCY: 'XAF',
    FRONTEND_URL: 'http://localhost:5173',
  },
}));
const eventsMock = {
  orderPaid: jest.fn(),
  orderPaymentFailed: jest.fn(),
  orderRefunded: jest.fn(),
};
jest.unstable_mockModule('../../notifications/orderEvents.js', () => eventsMock);
jest.unstable_mockModule('../providers/index.js', () => ({
  getPaymentProvider: () => providerMock,
}));

const { processWebhook, initiatePayment } = await import('../service.js');
const { ORDER_STATUS } = await import('../../../core/constants/orderStatus.js');
const { PAYMENT_STATUS } = await import('../../../core/constants/paymentStatus.js');
const { initiatePaymentSchema, webhookSchema } = await import('../schemas.js');

const order = {
  id: 'order-id',
  number: 'CMD-1',
  clientId: 'client-id',
  status: ORDER_STATUS.PENDING_PAYMENT,
  total: 1000,
};

const payment = {
  id: 'payment-id',
  orderId: order.id,
  provider: 'mock',
  externalRef: 'ref-1',
  amount: 1000,
  currency: 'XAF',
  status: PAYMENT_STATUS.PENDING,
  refundedAmount: 0,
  order,
};

describe('schemas', () => {
  test('initiatePaymentSchema accepte orderId et commandeId', () => {
    const uuid = '123e4567-e89b-42d3-a456-426614174000';
    expect(initiatePaymentSchema.parse({ orderId: uuid })).toEqual({ orderId: uuid });
    expect(initiatePaymentSchema.parse({ commandeId: uuid })).toEqual({ orderId: uuid });
    expect(() => initiatePaymentSchema.parse({})).toThrow();
  });

  test('webhookSchema valide statut, montant et devise', () => {
    expect(() =>
      webhookSchema.parse({ externalRef: 'x', status: 'REUSSI', amount: 1000, currency: 'XAF' }),
    ).toThrow();
    expect(() =>
      webhookSchema.parse({ externalRef: 'x', status: 'SUCCEEDED', amount: -1, currency: 'XAF' }),
    ).toThrow();
  });
});

describe('initiatePayment', () => {
  test('cree un Paiement PENDING avec reference unique, montant serveur, dans une transaction', async () => {
    prismaMock.order.findUnique.mockResolvedValue(order);
    providerMock.initiate.mockResolvedValue({
      externalRef: 'ext-1',
      redirectUrl: 'http://agregateur/redirect',
    });
    prismaMock.payment.create.mockImplementation(({ data }) =>
      Promise.resolve({ id: 'payment-id', ...data }),
    );

    const result = await initiatePayment(order.id, order.clientId);

    expect(prismaMock.order.findUnique).toHaveBeenCalledWith({ where: { id: order.id } });
    expect(providerMock.initiate).toHaveBeenCalledWith(
      expect.objectContaining({ amount: order.total, currency: 'XAF' }),
    );
    expect(prismaMock.$transaction).toHaveBeenCalledTimes(1);
    expect(prismaMock.payment.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        orderId: order.id,
        externalRef: 'ext-1',
        amount: order.total,
        currency: 'XAF',
        status: PAYMENT_STATUS.PENDING,
      }),
    });
    expect(result.redirectUrl).toBe('http://agregateur/redirect');
  });

  test('refuse une commande non PENDING_PAYMENT', async () => {
    prismaMock.order.findUnique.mockResolvedValue({ ...order, status: ORDER_STATUS.PAID });
    await expect(initiatePayment(order.id, order.clientId)).rejects.toMatchObject({ status: 409 });
  });
});

describe('processWebhook', () => {
  const event = {
    externalRef: 'ref-1',
    status: 'SUCCEEDED',
    amount: 1000,
    currency: 'XAF',
  };

  test('rejette une signature invalide', async () => {
    providerMock.parseWebhook.mockImplementation(() => {
      throw new Error('Signature invalide');
    });
    await expect(processWebhook(Buffer.from('{}'), {})).rejects.toMatchObject({ status: 401 });
  });

  test('succes : Paiement SUCCEEDED + Commande PAID dans une transaction', async () => {
    providerMock.parseWebhook.mockReturnValue(event);
    prismaMock.payment.findUnique
      .mockResolvedValueOnce(payment)
      .mockResolvedValueOnce({ ...payment, status: PAYMENT_STATUS.SUCCEEDED });
    prismaMock.order.findUnique
      .mockResolvedValueOnce(order)
      .mockResolvedValueOnce({ ...order, status: ORDER_STATUS.PAID });
    prismaMock.payment.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.order.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.orderStatusHistory.create.mockResolvedValue({});

    const result = await processWebhook(Buffer.from(JSON.stringify(event)), {});

    expect(prismaMock.$transaction).toHaveBeenCalledTimes(1);
    expect(prismaMock.payment.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: payment.id }),
        data: expect.objectContaining({ status: PAYMENT_STATUS.SUCCEEDED }),
      }),
    );
    expect(prismaMock.order.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: ORDER_STATUS.PAID } }),
    );
    expect(result.alreadyProcessed).toBe(false);
  });

  test('echec : Paiement FAILED + Commande PAYMENT_FAILED', async () => {
    const failedEvent = { ...event, status: 'FAILED' };
    providerMock.parseWebhook.mockReturnValue(failedEvent);
    prismaMock.payment.findUnique
      .mockResolvedValueOnce(payment)
      .mockResolvedValueOnce({ ...payment, status: PAYMENT_STATUS.FAILED });
    prismaMock.order.findUnique
      .mockResolvedValueOnce(order)
      .mockResolvedValueOnce({ ...order, status: ORDER_STATUS.PAYMENT_FAILED });
    prismaMock.payment.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.order.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.orderStatusHistory.create.mockResolvedValue({});

    await processWebhook(Buffer.from(JSON.stringify(failedEvent)), {});

    expect(prismaMock.payment.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: PAYMENT_STATUS.FAILED }) }),
    );
    expect(prismaMock.order.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: ORDER_STATUS.PAYMENT_FAILED } }),
    );
  });

  test('idempotence : une notification deja traitee n a aucun effet', async () => {
    providerMock.parseWebhook.mockReturnValue(event);
    prismaMock.payment.findUnique.mockResolvedValue({
      ...payment,
      status: PAYMENT_STATUS.SUCCEEDED,
    });

    const result = await processWebhook(Buffer.from(JSON.stringify(event)), {});

    expect(result.alreadyProcessed).toBe(true);
    expect(prismaMock.payment.updateMany).not.toHaveBeenCalled();
    expect(prismaMock.order.updateMany).not.toHaveBeenCalled();
  });

  test('rejette un montant ou une devise incoherent', async () => {
    providerMock.parseWebhook.mockReturnValue({ ...event, amount: 9999 });
    prismaMock.payment.findUnique.mockResolvedValue(payment);
    await expect(processWebhook(Buffer.from('{}'), {})).rejects.toMatchObject({ status: 400 });
  });
});
