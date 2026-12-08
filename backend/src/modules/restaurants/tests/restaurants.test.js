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
    order: { groupBy: jest.fn().mockResolvedValue([]) },
    review: { aggregate: jest.fn().mockResolvedValue({ _avg: { rating: null } }) },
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

  it('accepts multipart text fields on creation and never lets the image be removed', () => {
    expect(
      createRestaurantSchema.parse({
        name: 'Chez Mama',
        deliveryFee: '500',
        estimatedMins: '30',
        openingHours: '{"text":"10 h - 22 h"}',
      }),
    ).toMatchObject({ deliveryFee: 500, estimatedMins: 30, openingHours: { text: '10 h - 22 h' } });
    expect(createRestaurantSchema.safeParse({ name: 'X1', deliveryFee: 'abc' }).success).toBe(
      false,
    );
    expect(updateRestaurantSchema.safeParse({ photo: null }).success).toBe(false);
    expect(updateRestaurantSchema.safeParse({ photo: '' }).success).toBe(false);
  });
});

describe('restaurants service', () => {
  it('creates a restaurant in pending and closed state for its owner', async () => {
    const database = createDatabase();
    const service = createRestaurantsService({ database });

    const result = await service.createRestaurant('owner-id', {
      name: 'Chez Mama',
      photo: '/uploads/mama.jpg',
    });

    expect(database.restaurant.create).toHaveBeenCalledWith({
      data: {
        name: 'Chez Mama',
        photo: '/uploads/mama.jpg',
        ownerId: 'owner-id',
        status: 'PENDING',
        isOpen: false,
      },
      select: expect.any(Object),
    });
    expect(result).toMatchObject({ status: 'PENDING', isOpen: false, ownerId: 'owner-id' });
  });

  it('refuses to create a restaurant without an image', async () => {
    const database = createDatabase();
    const service = createRestaurantsService({ database });

    await expect(
      service.createRestaurant('owner-id', { name: 'Sans photo' }),
    ).rejects.toMatchObject({
      status: 400,
      message: expect.stringContaining('image du restaurant est obligatoire'),
    });
    expect(database.restaurant.create).not.toHaveBeenCalled();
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
      items: [
        {
          id: 'restaurant-id',
          name: 'Chez Mama',
          categories: [{ dishes: [{ name: 'Ndole' }] }, { dishes: [{ name: 'Eru' }] }],
        },
      ],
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
        ratingCount: true,
        estimatedMins: true,
        deliveryFee: true,
        isOpen: true,
        deliveryZone: true,
        categories: {
          select: {
            dishes: { where: { hidden: false, available: true }, select: { name: true } },
          },
        },
      },
    });
    expect(result).toEqual({
      items: [
        { id: 'restaurant-id', name: 'Chez Mama', dishNames: ['Ndole', 'Eru'], orderCount: 0 },
      ],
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

describe('dynamic ranking (popular, top_rated, recommended)', () => {
  const restaurants = [
    { id: 'a', name: 'Alpha', avgRating: 5, ratingCount: 1 },
    { id: 'b', name: 'Bravo', avgRating: 4.6, ratingCount: 60 },
    { id: 'c', name: 'Charlie', avgRating: 3.9, ratingCount: 20 },
  ];
  const setup = () => {
    const database = createDatabase({ total: 3, items: restaurants });
    database.order.groupBy.mockResolvedValue([
      { restaurantId: 'a', _count: { _all: 2 } },
      { restaurantId: 'b', _count: { _all: 40 } },
      { restaurantId: 'c', _count: { _all: 90 } },
    ]);
    database.review.aggregate.mockResolvedValue({ _avg: { rating: 4.2 } });
    return { database, service: createRestaurantsService({ database }) };
  };

  it('counts only real orders (not cancelled, refused, refunded or unpaid)', async () => {
    const { database, service } = setup();
    await service.listRestaurants({ sort: 'popular' });
    const { where } = database.order.groupBy.mock.calls[0][0];
    expect(where.status.in).toEqual(expect.arrayContaining(['PAID', 'ACCEPTED', 'DELIVERED']));
    for (const excluded of [
      'PENDING_PAYMENT',
      'PAYMENT_FAILED',
      'CANCELLED',
      'REFUSED',
      'REFUNDED',
    ]) {
      expect(where.status.in).not.toContain(excluded);
    }
  });

  it('sorts by number of orders for sort=popular', async () => {
    const { service } = setup();
    const { items } = await service.listRestaurants({ sort: 'popular' });
    expect(items.map((r) => r.id)).toEqual(['c', 'b', 'a']);
    expect(items[0].orderCount).toBe(90);
  });

  it('does not favour a restaurant with a single 5-star review (bayesian average)', async () => {
    const { service } = setup();
    const { items } = await service.listRestaurants({ sort: 'top_rated' });
    expect(items.map((r) => r.id)).toEqual(['b', 'a', 'c']);
  });

  it('combines rating and order volume for sort=recommended and paginates', async () => {
    const { service } = setup();
    const { items, pagination } = await service.listRestaurants({
      sort: 'recommended',
      page: 1,
      size: 2,
    });
    expect(items).toHaveLength(2);
    expect(items[0].id).toBe('b');
    expect(items[0]).toHaveProperty('rankingScore');
    expect(pagination).toEqual({ page: 1, size: 2, total: 3, totalPages: 2 });
  });
});
