// Tests du module promo (F-23) : verification cote client.
import { jest } from '@jest/globals';
import { createPromoService } from '../../src/modules/promo/service.js';

const promo = {
  id: 'p',
  code: 'NOEL',
  type: 'FIXED',
  value: 1000,
  active: true,
  usageLimit: 5,
  usedCount: 0,
};

function setup(found) {
  const database = { promoCode: { findUnique: jest.fn().mockResolvedValue(found) } };
  const cart = { getCart: jest.fn().mockResolvedValue({ subtotal: 4000 }) };
  return { service: createPromoService({ database, cart }), database };
}

describe('promo', () => {
  it('calcule la remise sur le sous-total du panier', async () => {
    const { service, database } = setup(promo);
    expect(await service.validate('u1', { code: 'noel' })).toMatchObject({
      code: 'NOEL',
      subtotal: 4000,
      discount: 1000,
    });
    expect(database.promoCode.findUnique).toHaveBeenCalledWith({ where: { code: 'NOEL' } });
  });

  it('code inconnu, epuise ou pas encore valable : message explicite', async () => {
    await expect(setup(null).service.validate('u1', { code: 'X' })).rejects.toMatchObject({
      status: 400,
    });
    await expect(
      setup({ ...promo, usedCount: 5 }).service.validate('u1', { code: 'X' }),
    ).rejects.toThrow("Ce code promo a atteint sa limite d'utilisation");
    await expect(
      setup({ ...promo, startsAt: new Date(Date.now() + 86_400_000) }).service.validate('u1', {
        code: 'X',
        subtotal: 10,
      }),
    ).rejects.toThrow("Ce code promo n'est pas encore valable");
  });
});
