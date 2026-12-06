import { jest } from '@jest/globals';
import {
  createRestaurantSchema,
  restaurantListQuerySchema,
  updateRestaurantSchema,
} from '../schemas.js';
import { createRestaurantsService } from '../service.js';

function createDatabase({ total = 0, items = [] } = {}) {
  const database = {
    restaurant: {
      count: jest.fn().mockResolvedValue(total),
      findMany: jest.fn().mockResolvedValue(items),
      create: jest.fn().mockImplementation(async ({ data }) => ({ id: 'new-id', ...data })),
      findFirst: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
  };
  database.$transaction = jest.fn((operations) => Promise.all(operations));
  return database;
}

describe('restaurant list query schema', () => {
  it('sets pagination defaults and validates filters', () => {
    expect(restaurantListQuerySchema.parse({})).toEqual({ page: 1, size: 20 });
    expect(
      restaurantListQuerySchema.safeParse({
        page: 0,
        size: 101,
        minRating: 5.1,
        minPrice: 3000,
        maxPrice: 1000,
      }).success,
    ).toBe(false);
  });
});

describe('restaurant management schemas', () => {
  it('requires a name and does not let the owner set the approval status', () => {
    expect(createRestaurantSchema.safeParse({ name: 'Chez Mama' }).success).toBe(true);
    expect(createRestaurantSchema.safeParse({ name: 'Chez Mama', status: 'ACTIVE' }).success).toBe(
      false,
    );
    expect(updateRestaurantSchema.safeParse({ status: 'ACTIVE' }).success).toBe(false);
  });

  it('validates editable fields and opening state', () => {
    expect(updateRestaurantSchema.safeParse({ isOpen: true }).success).toBe(true);
    expect(updateRestaurantSchema.safeParse({ deliveryFee: -1 }).success).toBe(false);
    expect(updateRestaurantSchema.safeParse({}).success).toBe(false);
  });
});

describe('restaurants service', () => {
  it('creates a restaurant in pending and closed state for its owner', async () => {
    const database = createDatabase();
    const service = createRestaurantsService({ database });

    const result = await service.createRestaurant('owner-id', { name: 'Chez Mama' });

    expect(database.restaurant.create).toHaveBeenCalledWith({
      data: { name: 'Chez Mama', ownerId: 'owner-id', status: 'PENDING', isOpen: false },
      select: expect.any(Object),
    });
    expect(result).toMatchObject({ status: 'PENDING', isOpen: false, ownerId: 'owner-id' });
  });

  it('only returns restaurants owned by the requesting restaurateur', async () => {
    const ownedRestaurant = { id: 'restaurant-id', ownerId: 'owner-id' };
    const database = createDatabase();
    database.restaurant.findFirst.mockResolvedValue(ownedRestaurant);
    const service = createRestaurantsService({ database });

    await expect(service.getOwnedRestaurant('owner-id', 'restaurant-id')).resolves.toEqual(
      ownedRestaurant,
    );
    expect(database.restaurant.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'restaurant-id', ownerId: 'owner-id' } }),
    );
  });

  it('hides restaurants belonging to another owner', async () => {
    const database = createDatabase();
    database.restaurant.findFirst.mockResolvedValue(null);
    const service = createRestaurantsService({ database });

    await expect(service.getOwnedRestaurant('owner-id', 'foreign-id')).rejects.toMatchObject({
      status: 404,
      code: 'NOT_FOUND',
    });
  });

  it('scopes updates by both restaurant and owner', async () => {
    const updatedRestaurant = { id: 'restaurant-id', ownerId: 'owner-id', isOpen: true };
    const database = createDatabase();
    database.restaurant.findFirst.mockResolvedValue(updatedRestaurant);
    const service = createRestaurantsService({ database });

    await expect(
      service.updateOwnedRestaurant('owner-id', 'restaurant-id', { isOpen: true }),
    ).resolves.toEqual(updatedRestaurant);
    expect(database.restaurant.updateMany).toHaveBeenCalledWith({
      where: { id: 'restaurant-id', ownerId: 'owner-id' },
      data: { isOpen: true },
    });
  });

  it('lists only active and open restaurants with stable pagination', async () => {
    const database = createDatabase({
      total: 1,
      items: [{ id: 'restaurant-id', name: 'Chez Mama' }],
    });
    const service = createRestaurantsService({ database });

    const result = await service.listRestaurants({ page: 2, size: 5 });

    const expectedWhere = { status: 'ACTIVE', isOpen: true };
    expect(database.restaurant.count).toHaveBeenCalledWith({ where: expectedWhere });
    expect(database.restaurant.findMany).toHaveBeenCalledWith({
      where: expectedWhere,
      skip: 5,
      take: 5,
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        name: true,
        cuisine: true,
        photo: true,
        avgRating: true,
        estimatedMins: true,
        deliveryFee: true,
        isOpen: true,
      },
    });
    expect(result).toEqual({
      items: [{ id: 'restaurant-id', name: 'Chez Mama' }],
      pagination: { page: 2, size: 5, total: 1, totalPages: 1 },
    });
  });

  it('can include closed restaurants when open=all (F-11)', async () => {
    const database = createDatabase();
    const service = createRestaurantsService({ database });
    await service.listRestaurants(restaurantListQuerySchema.parse({ open: 'all' }));
    expect(database.restaurant.count).toHaveBeenCalledWith({ where: { status: 'ACTIVE' } });
  });

  it('applies name, cuisine, rating and available-dish price filters', async () => {
    const database = createDatabase({ total: 0 });
    const service = createRestaurantsService({ database });
    const query = restaurantListQuerySchema.parse({
      search: 'mama',
      cuisine: 'camerounaise',
      minRating: '4.5',
      minPrice: '1000',
      maxPrice: '3000',
    });

    await service.listRestaurants(query);

    expect(database.restaurant.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          status: 'ACTIVE',
          isOpen: true,
          OR: [
            { name: { contains: 'mama', mode: 'insensitive' } },
            { cuisine: { contains: 'mama', mode: 'insensitive' } },
            {
              categories: {
                some: {
                  dishes: {
                    some: { hidden: false, name: { contains: 'mama', mode: 'insensitive' } },
                  },
                },
              },
            },
          ],
          cuisine: { contains: 'camerounaise', mode: 'insensitive' },
          avgRating: { gte: 4.5 },
          categories: {
            some: {
              dishes: {
                some: {
                  available: true,
                  hidden: false,
                  price: { gte: 1000, lte: 3000 },
                },
              },
            },
          },
        },
        skip: 0,
        take: 20,
      }),
    );
  });
});
