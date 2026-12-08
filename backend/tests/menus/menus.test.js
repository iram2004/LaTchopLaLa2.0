// Tests du module menus : proprietaire uniquement, plats commandes non supprimables (F-14, F-15).
import { jest } from '@jest/globals';
import { createMenusService } from '../../src/modules/menus/service.js';
import { dishInputSchema, optionInputSchema } from '../../src/modules/menus/schemas.js';

const OWNER = { id: 'owner-1', role: 'RESTAURATEUR' };
const OTHER = { id: 'owner-2', role: 'RESTAURATEUR' };
const CATEGORY_ID = '11111111-1111-1111-1111-111111111111';

function setup() {
  const database = {
    restaurant: {
      findUnique: jest.fn().mockResolvedValue({
        id: 'r1',
        ownerId: OWNER.id,
        status: 'PENDING',
        owner: { status: 'ACTIVE' },
      }),
      update: jest.fn(),
    },
    category: {
      findUnique: jest.fn().mockResolvedValue({
        id: CATEGORY_ID,
        restaurantId: 'r1',
        restaurant: { id: 'r1', ownerId: OWNER.id },
      }),
      count: jest.fn().mockResolvedValue(2),
      create: jest.fn(async ({ data }) => data),
    },
    dish: {
      findUnique: jest.fn().mockResolvedValue({
        id: 'd1',
        categoryId: CATEGORY_ID,
        category: { restaurantId: 'r1', restaurant: { id: 'r1', ownerId: OWNER.id } },
      }),
      create: jest.fn(async ({ data }) => data),
      update: jest.fn(async ({ data }) => data),
      delete: jest.fn(),
      count: jest.fn().mockResolvedValue(1),
    },
    dishOption: { create: jest.fn(async ({ data }) => data) },
    orderItem: { count: jest.fn().mockResolvedValue(0) },
    cartItem: { deleteMany: jest.fn() },
    $transaction: jest.fn(async (ops) => Promise.all(ops)),
  };
  return { service: createMenusService({ database }), database };
}

describe('menus schemas', () => {
  it('prix entier positif, champs multipart convertis', () => {
    expect(
      dishInputSchema.parse({
        categoryId: CATEGORY_ID,
        name: 'Ndole',
        price: '2500',
        hidden: 'false',
      }),
    ).toMatchObject({
      price: 2500,
      hidden: false,
    });
    expect(
      dishInputSchema.safeParse({ categoryId: CATEGORY_ID, name: 'X', price: -1 }).success,
    ).toBe(false);
    expect(optionInputSchema.safeParse({ name: 'Grande', priceDelta: -100 }).success).toBe(false);
  });
});

describe('menus service', () => {
  it('cree une categorie en fin de liste', async () => {
    const { service } = setup();
    expect(await service.createCategory('r1', OWNER, { name: 'Boissons' })).toEqual({
      restaurantId: 'r1',
      name: 'Boissons',
      position: 3,
    });
  });

  it('un restaurateur ne gere pas le menu d un autre', async () => {
    const { service } = setup();
    await expect(service.createCategory('r1', OTHER, { name: 'X' })).rejects.toMatchObject({
      status: 403,
    });
    await expect(service.updateDish('d1', OTHER, { price: 1 })).rejects.toMatchObject({
      status: 403,
    });
  });

  it('refuse une categorie d un autre restaurant', async () => {
    const { service, database } = setup();
    database.category.findUnique.mockResolvedValue({ id: CATEGORY_ID, restaurantId: 'r9' });
    await expect(
      service.createDish('r1', OWNER, { categoryId: CATEGORY_ID, name: 'X', price: 100 }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('photo stockee sous /uploads avec le nom aleatoire', async () => {
    const { service, database } = setup();
    await service.setDishPhoto('d1', OWNER, 'abc.png');
    expect(database.dish.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { photo: '/uploads/abc.png' } }),
    );
  });

  it('un plat deja commande ne se supprime pas (il se masque)', async () => {
    const { service, database } = setup();
    database.orderItem.count.mockResolvedValue(3);
    await expect(service.deleteDish('d1', OWNER)).rejects.toMatchObject({ status: 409 });
    database.orderItem.count.mockResolvedValue(0);
    await expect(service.deleteDish('d1', OWNER)).resolves.toEqual({ id: 'd1', deleted: true });
  });

  it('ajoute une option de plat (F-15)', async () => {
    const { service } = setup();
    expect(await service.createOption('d1', OWNER, { name: 'Grande', priceDelta: 500 })).toEqual({
      name: 'Grande',
      priceDelta: 500,
      dishId: 'd1',
    });
  });
});
