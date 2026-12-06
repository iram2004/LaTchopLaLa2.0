// Tests F-43 : course creee a l'acceptation, premier livreur qui accepte, disponibilite.
import { jest } from '@jest/globals';

const tx = { delivery: { findUnique: jest.fn(), updateMany: jest.fn(), create: jest.fn() } };
const prismaMock = {
  $transaction: jest.fn(async (arg) => (typeof arg === 'function' ? arg(tx) : Promise.all(arg))),
  user: { findUnique: jest.fn(), update: jest.fn() },
  delivery: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
};
const eventsMock = {
  deliveryAccepted: jest.fn(),
  orderOutForDelivery: jest.fn(),
  orderDelivered: jest.fn(),
};
jest.unstable_mockModule('../../src/core/prisma.js', () => ({ prisma: prismaMock }));
jest.unstable_mockModule('../../src/modules/notifications/orderEvents.js', () => eventsMock);

const service = await import('../../src/modules/deliveries/service.js');

const courier = { id: 'k1', role: 'COURIER', status: 'ACTIVE', isAvailable: true, zone: 'Akwa' };

beforeEach(() => {
  jest.clearAllMocks();
  prismaMock.user.findUnique.mockResolvedValue(courier);
});

describe('createDeliveryForOrder', () => {
  it('cree une course AVAILABLE avec un code a 4 chiffres, une seule fois', async () => {
    tx.delivery.findUnique.mockResolvedValueOnce(null);
    tx.delivery.create.mockImplementation(async ({ data }) => data);
    const created = await service.createDeliveryForOrder(tx, 'o1');
    expect(created).toMatchObject({ orderId: 'o1', status: 'AVAILABLE' });
    expect(created.confirmationCode).toMatch(/^\d{4}$/);
    tx.delivery.findUnique.mockResolvedValueOnce({ id: 'existing' });
    expect(await service.createDeliveryForOrder(tx, 'o1')).toEqual({ id: 'existing' });
  });
});

describe('acceptDelivery (premier qui accepte)', () => {
  it('attribue la course et masque le code au livreur', async () => {
    tx.delivery.findUnique
      .mockResolvedValueOnce({ id: 'd1', order: { status: 'ACCEPTED' } })
      .mockResolvedValueOnce({
        id: 'd1',
        orderId: 'o1',
        courierId: 'k1',
        status: 'ACCEPTED',
        confirmationCode: '1234',
      });
    tx.delivery.updateMany.mockResolvedValue({ count: 1 });
    const result = await service.acceptDelivery('d1', 'k1');
    expect(tx.delivery.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'd1', status: 'AVAILABLE', courierId: null } }),
    );
    expect(result.confirmationCode).toBeUndefined();
    expect(eventsMock.deliveryAccepted).toHaveBeenCalledWith('o1');
  });

  it('second livreur : 409', async () => {
    tx.delivery.findUnique.mockResolvedValueOnce({ id: 'd1', order: { status: 'READY' } });
    tx.delivery.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.acceptDelivery('d1', 'k2')).rejects.toMatchObject({ status: 409 });
  });

  it('livreur indisponible : 409', async () => {
    prismaMock.user.findUnique.mockResolvedValue({ ...courier, isAvailable: false });
    await expect(service.acceptDelivery('d1', 'k1')).rejects.toMatchObject({ status: 409 });
  });

  it('commande annulee : la course n est plus disponible', async () => {
    tx.delivery.findUnique.mockResolvedValueOnce({ id: 'd1', order: { status: 'REFUNDED' } });
    await expect(service.acceptDelivery('d1', 'k1')).rejects.toMatchObject({ status: 409 });
  });
});

describe('courses disponibles', () => {
  it('filtre par zone du livreur et statut de commande', async () => {
    await service.listAvailableDeliveries('k1', { page: 1, size: 10 });
    const where = prismaMock.delivery.count.mock.calls[0][0].where;
    expect(where).toMatchObject({ status: 'AVAILABLE', courierId: null });
    expect(where.order.status.in).toEqual(['ACCEPTED', 'PREPARING', 'READY']);
    expect(where.order.restaurant.OR[1]).toEqual({
      deliveryZone: { equals: 'Akwa', mode: 'insensitive' },
    });
  });

  it('change la disponibilite ; refuse un non-livreur', async () => {
    prismaMock.user.update.mockResolvedValue({ id: 'k1', isAvailable: true });
    expect(await service.setAvailability('k1', true)).toEqual({ id: 'k1', isAvailable: true });
    prismaMock.user.findUnique.mockResolvedValue({ id: 'c1', role: 'CLIENT' });
    await expect(service.setAvailability('c1', true)).rejects.toMatchObject({ status: 403 });
  });
});
