// Tests du module deliveries (F-43 a F-46) : schemas Zod, machine a etats stricte,
// service avec prisma mocke (aucune base requise).
import { jest } from '@jest/globals';

import {
  updateStatusSchema,
  validateDeliverySchema,
  DELIVERY_STATUS,
} from '../../src/modules/deliveries/schemas.js';

// --- Machine a etats + schemas (purs) ---------------------------------------

const tx = {
  delivery: { findUnique: jest.fn(), updateMany: jest.fn(), update: jest.fn() },
  user: { findFirst: jest.fn() },
  order: { findUnique: jest.fn(), updateMany: jest.fn() },
  orderStatusHistory: { create: jest.fn() },
};

const prismaMock = {
  $transaction: jest.fn(async (fn) => fn(tx)),
  delivery: { findUnique: jest.fn() },
};

jest.unstable_mockModule('../../src/core/prisma.js', () => ({ prisma: prismaMock }));
const eventsMock = {
  orderDelivered: jest.fn(),
  orderOutForDelivery: jest.fn(),
  deliveryAccepted: jest.fn(),
};
jest.unstable_mockModule('../../src/modules/notifications/orderEvents.js', () => eventsMock);

const service = await import('../../src/modules/deliveries/service.js');

const COURIER_ID = '11111111-1111-1111-1111-111111111111';
const DELIVERY_ID = '22222222-2222-2222-2222-222222222222';
const ORDER_ID = '33333333-3333-3333-3333-333333333333';

beforeEach(() => {
  jest.clearAllMocks();
  prismaMock.$transaction.mockImplementation(async (fn) => fn(tx));
});

describe('Schemas Zod', () => {
  it('accepte statut canonique + alias FR RECUPEREE / EN_COURS', () => {
    expect(updateStatusSchema.parse({ statut: 'RECUPEREE' })).toEqual({
      targetStatus: DELIVERY_STATUS.PICKED_UP,
    });
    expect(updateStatusSchema.parse({ statut: 'PICKED_UP' })).toEqual({
      targetStatus: DELIVERY_STATUS.PICKED_UP,
    });
    expect(updateStatusSchema.parse({ status: 'EN_COURS' })).toEqual({
      targetStatus: DELIVERY_STATUS.DELIVERING,
    });
    expect(updateStatusSchema.parse({ statut: 'DELIVERING' })).toEqual({
      targetStatus: DELIVERY_STATUS.DELIVERING,
    });
  });

  it('refuse le statut final LIVREE / DELIVERED sur PATCH statut (code exige)', () => {
    expect(updateStatusSchema.safeParse({ statut: 'LIVREE' }).success).toBe(false);
    expect(updateStatusSchema.safeParse({ statut: 'DELIVERED' }).success).toBe(false);
    expect(updateStatusSchema.safeParse({}).success).toBe(false);
  });

  it('codeConfirmation : 4 chiffres obligatoires + alias confirmationCode', () => {
    expect(validateDeliverySchema.parse({ codeConfirmation: '1234' })).toEqual({
      confirmationCode: '1234',
    });
    expect(validateDeliverySchema.parse({ confirmationCode: '0000' })).toEqual({
      confirmationCode: '0000',
    });
    expect(validateDeliverySchema.safeParse({ codeConfirmation: '123' }).success).toBe(false);
    expect(validateDeliverySchema.safeParse({ codeConfirmation: '12a4' }).success).toBe(false);
    expect(validateDeliverySchema.safeParse({ codeConfirmation: '' }).success).toBe(false);
    expect(validateDeliverySchema.safeParse({}).success).toBe(false);
  });
});

describe('Machine a etats livraison', () => {
  const S = DELIVERY_STATUS;
  it('ordre strict AVAILABLE -> ACCEPTED -> PICKED_UP -> DELIVERING -> DELIVERED', () => {
    expect(service.canTransitionDelivery(S.AVAILABLE, S.ACCEPTED)).toBe(true);
    expect(service.canTransitionDelivery(S.ACCEPTED, S.PICKED_UP)).toBe(true);
    expect(service.canTransitionDelivery(S.PICKED_UP, S.DELIVERING)).toBe(true);
    expect(service.canTransitionDelivery(S.DELIVERING, S.DELIVERED)).toBe(true);
  });
  it('aucune etape sautable', () => {
    expect(service.canTransitionDelivery(S.AVAILABLE, S.PICKED_UP)).toBe(false);
    expect(service.canTransitionDelivery(S.ACCEPTED, S.DELIVERING)).toBe(false);
    expect(service.canTransitionDelivery(S.PICKED_UP, S.DELIVERED)).toBe(false);
  });
  it('DELIVERED terminal, aucun retour', () => {
    expect(service.canTransitionDelivery(S.DELIVERED, S.DELIVERING)).toBe(false);
    expect(service.canTransitionDelivery(S.DELIVERED, S.DELIVERED)).toBe(false);
  });
});

// --- F-43 : attribution automatique -----------------------------------------

describe('assignCourier (F-43)', () => {
  it('assigne un livreur COURIER + ACTIVE disponible et passe ACCEPTED', async () => {
    const delivery = { id: DELIVERY_ID, orderId: ORDER_ID, courierId: null, status: 'AVAILABLE' };
    const courier = { id: COURIER_ID, role: 'COURIER', status: 'ACTIVE' };
    tx.delivery.findUnique
      .mockResolvedValueOnce(delivery)
      .mockResolvedValueOnce({ ...delivery, courierId: COURIER_ID, status: 'ACCEPTED' });
    tx.user.findFirst.mockResolvedValue(courier);
    tx.delivery.updateMany.mockResolvedValue({ count: 1 });

    const result = await service.assignCourier(DELIVERY_ID);

    expect(tx.user.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { role: 'COURIER', status: 'ACTIVE', isAvailable: true } }),
    );
    expect(tx.delivery.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: DELIVERY_ID, courierId: null }),
        data: expect.objectContaining({ courierId: COURIER_ID, status: 'ACCEPTED' }),
      }),
    );
    expect(result.courier.id).toBe(COURIER_ID);
    expect(result.delivery.status).toBe('ACCEPTED');
  });

  it('aucun livreur disponible -> 409', async () => {
    tx.delivery.findUnique.mockResolvedValue({
      id: DELIVERY_ID,
      courierId: null,
      status: 'AVAILABLE',
    });
    tx.user.findFirst.mockResolvedValue(null);
    await expect(service.assignCourier(DELIVERY_ID)).rejects.toMatchObject({
      status: 409,
      message: 'Aucun livreur disponible',
    });
  });

  it('course deja attribuee -> 409', async () => {
    tx.delivery.findUnique.mockResolvedValue({
      id: DELIVERY_ID,
      courierId: COURIER_ID,
      status: 'ACCEPTED',
    });
    await expect(service.assignCourier(DELIVERY_ID)).rejects.toMatchObject({
      status: 409,
      message: 'Livreur déjà assigné',
    });
  });
});

// --- F-45 : statut + validation --------------------------------------------

describe('updateDeliveryStatus (F-45)', () => {
  const base = { id: DELIVERY_ID, orderId: ORDER_ID, courierId: COURIER_ID, status: 'ACCEPTED' };

  it('Livreur non assigné -> 409', async () => {
    tx.delivery.findUnique.mockResolvedValue({ ...base, courierId: null });
    await expect(
      service.updateDeliveryStatus(DELIVERY_ID, COURIER_ID, 'PICKED_UP'),
    ).rejects.toMatchObject({ status: 409, message: 'Livreur non assigné' });
  });

  it('autre livreur -> 403', async () => {
    tx.delivery.findUnique.mockResolvedValue(base);
    await expect(
      service.updateDeliveryStatus(
        DELIVERY_ID,
        '99999999-9999-9999-9999-999999999999',
        'PICKED_UP',
      ),
    ).rejects.toMatchObject({ status: 403 });
  });

  it('transition invalide -> 409', async () => {
    tx.delivery.findUnique.mockResolvedValue(base); // ACCEPTED -> DELIVERING interdit
    await expect(
      service.updateDeliveryStatus(DELIVERY_ID, COURIER_ID, 'DELIVERING'),
    ).rejects.toMatchObject({ status: 409 });
  });
});

describe('validateDelivery (F-45)', () => {
  const delivering = {
    id: DELIVERY_ID,
    orderId: ORDER_ID,
    courierId: COURIER_ID,
    status: 'DELIVERING',
    confirmationCode: '1234',
    order: { id: ORDER_ID, number: 'CMD-1', clientId: 'c', status: 'DELIVERING' },
  };

  it('Code de confirmation invalide -> 400 et essai compte', async () => {
    tx.delivery.findUnique.mockResolvedValue({ ...delivering, codeAttempts: 1 });
    await expect(service.validateDelivery(DELIVERY_ID, COURIER_ID, '9999')).rejects.toMatchObject({
      status: 400,
      message: 'Code de confirmation invalide',
      details: { remainingAttempts: 3 },
    });
    expect(tx.delivery.update).toHaveBeenCalledWith({
      where: { id: DELIVERY_ID },
      data: { codeAttempts: 2 },
    });
    expect(tx.delivery.updateMany).not.toHaveBeenCalled();
    expect(eventsMock.orderDelivered).not.toHaveBeenCalled();
  });

  it('5 essais epuises -> 409 meme avec le bon code', async () => {
    tx.delivery.findUnique.mockResolvedValue({ ...delivering, codeAttempts: 5 });
    await expect(service.validateDelivery(DELIVERY_ID, COURIER_ID, '1234')).rejects.toMatchObject({
      status: 409,
    });
    expect(tx.delivery.updateMany).not.toHaveBeenCalled();
  });

  it('paiement a la livraison : encaissement obligatoire', async () => {
    tx.delivery.findUnique.mockResolvedValue({
      ...delivering,
      order: { ...delivering.order, paymentMethod: 'CASH' },
    });
    await expect(service.validateDelivery(DELIVERY_ID, COURIER_ID, '1234')).rejects.toMatchObject({
      status: 400,
    });
  });

  it('Livreur non assigné -> 409', async () => {
    tx.delivery.findUnique.mockResolvedValue({ ...delivering, courierId: null });
    await expect(service.validateDelivery(DELIVERY_ID, COURIER_ID, '1234')).rejects.toMatchObject({
      status: 409,
      message: 'Livreur non assigné',
    });
  });

  it('code valide -> Livraison LIVREE + Commande LIVREE (transaction)', async () => {
    tx.delivery.findUnique.mockResolvedValue(delivering);
    tx.delivery.updateMany.mockResolvedValue({ count: 1 });
    tx.order.updateMany.mockResolvedValue({ count: 1 });
    tx.orderStatusHistory.create.mockResolvedValue({});
    tx.delivery.findUnique.mockResolvedValue(delivering); // pour le re-fetch
    tx.order.findUnique.mockResolvedValue({ ...delivering.order, status: 'DELIVERED' });

    await service.validateDelivery(DELIVERY_ID, COURIER_ID, '1234');

    expect(tx.delivery.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'DELIVERED' }) }),
    );
    expect(tx.order.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: 'DELIVERED' } }),
    );
    expect(tx.orderStatusHistory.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'DELIVERED' }) }),
    );
    expect(eventsMock.orderDelivered).toHaveBeenCalledWith(ORDER_ID);
  });
});
