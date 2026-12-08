// Publication automatique des restaurants : visible sans action admin quand les conditions sont reunies.
import { jest } from '@jest/globals';
import {
  publicationChecklist,
  syncOwnerRestaurants,
  syncRestaurantPublication,
} from '../../src/modules/restaurants/publication.js';

function db({ status = 'PENDING', ownerStatus = 'ACTIVE', dishes = 1 } = {}) {
  return {
    restaurant: {
      findUnique: jest.fn().mockResolvedValue({ id: 'r1', status, owner: { status: ownerStatus } }),
      findMany: jest.fn().mockResolvedValue([{ id: 'r1' }]),
      update: jest.fn(),
    },
    dish: { count: jest.fn().mockResolvedValue(dishes) },
  };
}

describe('publication automatique', () => {
  it('publie un restaurant valide avec au moins un plat disponible', async () => {
    const database = db();
    await expect(syncRestaurantPublication(database, 'r1')).resolves.toBe('ACTIVE');
    expect(database.restaurant.update).toHaveBeenCalledWith({
      where: { id: 'r1' },
      data: { status: 'ACTIVE' },
    });
    expect(database.dish.count).toHaveBeenCalledWith({
      where: { available: true, hidden: false, category: { restaurantId: 'r1' } },
    });
  });

  it('masque un restaurant sans plat disponible', async () => {
    const database = db({ status: 'ACTIVE', dishes: 0 });
    await expect(syncRestaurantPublication(database, 'r1')).resolves.toBe('PENDING');
    expect(database.restaurant.update).toHaveBeenCalledWith({
      where: { id: 'r1' },
      data: { status: 'PENDING' },
    });
  });

  it('ne publie pas si le compte restaurateur n est pas valide', async () => {
    const database = db({ ownerStatus: 'PENDING' });
    await expect(syncRestaurantPublication(database, 'r1')).resolves.toBe('PENDING');
    expect(database.restaurant.update).not.toHaveBeenCalled();
  });

  it('ne leve jamais une suspension administrateur', async () => {
    const database = db({ status: 'SUSPENDED' });
    await expect(syncRestaurantPublication(database, 'r1')).resolves.toBe('SUSPENDED');
    expect(database.restaurant.update).not.toHaveBeenCalled();
  });

  it('retire les restaurants d un restaurateur suspendu', async () => {
    const database = db({ status: 'ACTIVE', ownerStatus: 'SUSPENDED' });
    await syncOwnerRestaurants(database, 'owner-1');
    expect(database.restaurant.update).toHaveBeenCalledWith({
      where: { id: 'r1' },
      data: { status: 'PENDING' },
    });
  });

  it('checklist lisible pour le restaurateur', () => {
    expect(
      publicationChecklist({ ownerActive: true, suspended: false, availableDishes: 0 }),
    ).toEqual({
      ownerValidated: true,
      notSuspended: true,
      hasAvailableDish: false,
      publishable: false,
    });
  });
});
