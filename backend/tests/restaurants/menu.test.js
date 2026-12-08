// Regression : menu public consulte sans compte (ownerId vide = UUID invalide en base).
import { jest } from '@jest/globals';
import { createRestaurantsService } from '../../src/modules/restaurants/service.js';

it('GET menu anonyme : ne filtre jamais sur un ownerId vide et masque les plats caches', async () => {
  const database = {
    restaurant: {
      findUnique: jest.fn().mockResolvedValue({ id: 'r1', status: 'ACTIVE', ownerId: 'o1' }),
      count: jest.fn(),
    },
    category: { findMany: jest.fn().mockResolvedValue([]) },
    order: { groupBy: jest.fn().mockResolvedValue([]) },
  };
  const service = createRestaurantsService({ database });
  await service.getMenu('r1', undefined);
  expect(database.restaurant.count).not.toHaveBeenCalled();
  expect(database.category.findMany.mock.calls[0][0].select.dishes.where).toEqual({ hidden: false });
});
