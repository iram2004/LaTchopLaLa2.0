// Tests du module users (F-05) : une seule adresse par defaut.
import { jest } from '@jest/globals';
import { createUsersService } from '../../src/modules/users/service.js';
import { addressInputSchema, updateProfileSchema } from '../../src/modules/users/schemas.js';

function setup({ count = 0, address = { id: 'a1', userId: 'u1', isDefault: false } } = {}) {
  const tx = {
    address: {
      count: jest.fn().mockResolvedValue(count),
      updateMany: jest.fn(),
      create: jest.fn(async ({ data }) => data),
      update: jest.fn(async ({ data }) => data),
      delete: jest.fn(),
      findFirst: jest.fn().mockResolvedValue({ id: 'a2' }),
    },
  };
  const database = {
    address: { findFirst: jest.fn().mockResolvedValue(address) },
    $transaction: jest.fn(async (fn) => fn(tx)),
  };
  return { service: createUsersService({ database }), tx };
}

describe('users', () => {
  it('valide les champs d adresse et de profil', () => {
    expect(addressInputSchema.safeParse({ street: 'Rue 1', city: 'Douala' }).success).toBe(true);
    expect(addressInputSchema.safeParse({ city: 'Douala' }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ role: 'ADMIN' }).success).toBe(false);
  });

  it('la premiere adresse devient l adresse par defaut', async () => {
    const { service, tx } = setup({ count: 0 });
    const created = await service.createAddress('u1', { street: 'Rue 1', city: 'Douala' });
    expect(created.isDefault).toBe(true);
    expect(tx.address.updateMany).toHaveBeenCalledWith({
      where: { userId: 'u1', isDefault: true },
      data: { isDefault: false },
    });
  });

  it('une adresse supplementaire n est pas par defaut sauf demande', async () => {
    const { service } = setup({ count: 2 });
    expect((await service.createAddress('u1', { street: 'R', city: 'Douala' })).isDefault).toBe(
      false,
    );
  });

  it('supprimer l adresse par defaut en promeut une autre', async () => {
    const { service, tx } = setup({ address: { id: 'a1', userId: 'u1', isDefault: true } });
    await service.deleteAddress('u1', 'a1');
    expect(tx.address.update).toHaveBeenCalledWith({
      where: { id: 'a2' },
      data: { isDefault: true },
    });
  });

  it('adresse d un autre utilisateur : 404', async () => {
    const { service } = setup({ address: null });
    await expect(service.updateAddress('u1', 'a9', { city: 'Yaounde' })).rejects.toMatchObject({
      status: 404,
    });
  });

  it('seul un livreur renseigne une zone', async () => {
    const { service } = setup();
    await expect(
      service.updateProfile({ id: 'u1', role: 'CLIENT' }, { zone: 'Akwa' }),
    ).rejects.toMatchObject({
      status: 400,
    });
  });
});
