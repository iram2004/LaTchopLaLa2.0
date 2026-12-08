// Logique metier du module "restaurants" (acces base via prisma depuis ../../core/prisma.js).
import { prisma } from '../../core/prisma.js';
import { badRequest, notFound } from '../../core/errors.js';
import { pageArgs, paginated, periodWhere } from '../../core/pagination.js';
import { countOrdersByRestaurant, globalAverageRating, sortRestaurants } from './ranking.js';

const managedRestaurantFields = {
  id: true,
  name: true,
  description: true,
  cuisine: true,
  photo: true,
  openingHours: true,
  deliveryZone: true,
  deliveryFee: true,
  estimatedMins: true,
  isOpen: true,
  status: true,
  avgRating: true,
  ratingCount: true,
  createdAt: true,
  updatedAt: true,
};

const publicListFields = {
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
  // Noms des plats commandables : la recherche client filtre aussi par nom de plat.
  categories: {
    select: { dishes: { where: { hidden: false, available: true }, select: { name: true } } },
  },
};

// Remplace les categories par une simple liste de noms de plats.
const withDishNames = ({ categories, ...restaurant }) => ({
  ...restaurant,
  dishNames: (categories ?? []).flatMap((category) => category.dishes.map((dish) => dish.name)),
});

const publicDetailFields = {
  id: true,
  name: true,
  description: true,
  cuisine: true,
  photo: true,
  openingHours: true,
  deliveryZone: true,
  deliveryFee: true,
  estimatedMins: true,
  isOpen: true,
  avgRating: true,
  ratingCount: true,
};

// Statuts comptes dans le chiffre d'affaires restaurateur (commande payee et non remboursee).
const REVENUE_STATUSES = [
  'PAID',
  'ACCEPTED',
  'PREPARING',
  'READY',
  'DELIVERING',
  'COLLECTED',
  'DELIVERED',
];

const dishPublicSelect = {
  id: true,
  name: true,
  description: true,
  price: true,
  photo: true,
  available: true,
  options: {
    where: { available: true },
    orderBy: [{ groupName: 'asc' }, { priceDelta: 'asc' }],
    select: { id: true, groupName: true, name: true, priceDelta: true },
  },
};

export function createRestaurantsService({ database = prisma } = {}) {
  const findOwned = async (ownerId, id, select = managedRestaurantFields) => {
    const restaurant = await database.restaurant.findFirst({ where: { id, ownerId }, select });
    if (!restaurant) throw notFound('Restaurant introuvable');
    return restaurant;
  };

  return {
    async listOwnedRestaurants(ownerId) {
      return database.restaurant.findMany({
        where: { ownerId },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        select: managedRestaurantFields,
      });
    },

    async createRestaurant(ownerId, input) {
      if (!input.photo) {
        throw badRequest('Une image du restaurant est obligatoire (JPEG ou PNG, 2 Mo maximum)');
      }
      return database.restaurant.create({
        data: {
          ...input,
          ownerId,
          status: 'PENDING',
          isOpen: false,
        },
        select: managedRestaurantFields,
      });
    },

    async getOwnedRestaurant(ownerId, id) {
      return findOwned(ownerId, id);
    },

    async updateOwnedRestaurant(ownerId, id, input) {
      const where = { id, ownerId };
      const result = await database.restaurant.updateMany({
        where,
        data: input,
      });
      if (result.count === 0) throw notFound('Restaurant introuvable');
      return database.restaurant.findFirst({ where, select: managedRestaurantFields });
    },

    // Photo du restaurant (JPEG/PNG, 2 Mo, nom aleatoire via uploadImage).
    async setOwnedRestaurantPhoto(ownerId, id, filename) {
      return this.updateOwnedRestaurant(ownerId, id, { photo: `/uploads/${filename}` });
    },

    // F-12 : fiche publique. Le proprietaire voit aussi son restaurant non valide.
    async getRestaurant(id, user) {
      const restaurant = await database.restaurant.findUnique({
        where: { id },
        select: { ...publicDetailFields, status: true, ownerId: true },
      });
      const isOwner = restaurant && user && restaurant.ownerId === user.id;
      const isAdmin = user?.role === 'ADMIN';
      if (!restaurant || (restaurant.status !== 'ACTIVE' && !isOwner && !isAdmin)) {
        throw notFound('Restaurant introuvable');
      }
      const counts = await countOrdersByRestaurant(database, [restaurant.id]);
      const rest = { ...restaurant, orderCount: counts[restaurant.id] ?? 0 };
      delete rest.ownerId;
      if (!isOwner && !isAdmin) delete rest.status;
      return rest;
    },

    // F-12 : menu public groupe par categorie ; plats masques exclus, indisponibles signales.
    // Le proprietaire (ou l'admin) voit aussi les plats masques, avec toutes les options.
    async getMenu(id, user) {
      const restaurant = await this.getRestaurant(id, user);
      const owned =
        user?.role === 'ADMIN' ||
        (Boolean(user) &&
          (await database.restaurant.count({ where: { id, ownerId: user.id } })) > 0);
      const categories = await database.category.findMany({
        where: { restaurantId: id },
        orderBy: [{ position: 'asc' }, { name: 'asc' }],
        select: {
          id: true,
          name: true,
          position: true,
          dishes: {
            where: owned ? {} : { hidden: false },
            orderBy: { name: 'asc' },
            select: owned
              ? { ...dishPublicSelect, hidden: true, options: { orderBy: [{ groupName: 'asc' }] } }
              : dishPublicSelect,
          },
        },
      });
      return { restaurant, categories };
    },

    async listRestaurants({
      page = 1,
      size = 20,
      search,
      cuisine,
      minRating,
      minPrice,
      maxPrice,
      open = 'true',
      sort = 'name',
    } = {}) {
      const hasPriceFilter = minPrice !== undefined || maxPrice !== undefined;
      const where = {
        status: 'ACTIVE',
        ...(open !== 'all' && { isOpen: open === 'true' }),
        // F-11 : recherche par nom de restaurant, type de cuisine ou nom de plat.
        ...(search && {
          OR: [
            { name: { contains: search, mode: 'insensitive' } },
            { cuisine: { contains: search, mode: 'insensitive' } },
            {
              categories: {
                some: {
                  dishes: {
                    some: { hidden: false, name: { contains: search, mode: 'insensitive' } },
                  },
                },
              },
            },
          ],
        }),
        ...(cuisine && { cuisine: { contains: cuisine, mode: 'insensitive' } }),
        ...(minRating !== undefined && { avgRating: { gte: minRating } }),
        ...(hasPriceFilter && {
          categories: {
            some: {
              dishes: {
                some: {
                  available: true,
                  hidden: false,
                  price: {
                    ...(minPrice !== undefined && { gte: minPrice }),
                    ...(maxPrice !== undefined && { lte: maxPrice }),
                  },
                },
              },
            },
          },
        }),
      };
      const skip = (page - 1) * size;
      let total;
      let items;
      if (sort === 'name') {
        [total, items] = await database.$transaction([
          database.restaurant.count({ where }),
          database.restaurant.findMany({
            where,
            skip,
            take: size,
            orderBy: [{ name: 'asc' }, { id: 'asc' }],
            select: publicListFields,
          }),
        ]);
        const counts = await countOrdersByRestaurant(
          database,
          items.map((r) => r.id),
        );
        items = items.map((r) => ({ ...withDishNames(r), orderCount: counts[r.id] ?? 0 }));
      } else {
        // Classement dynamique : calcule sur tous les restaurants filtres, puis pagine.
        const all = await database.restaurant.findMany({ where, select: publicListFields });
        const [counts, globalRating] = await Promise.all([
          countOrdersByRestaurant(
            database,
            all.map((r) => r.id),
          ),
          globalAverageRating(database),
        ]);
        const ranked = sortRestaurants(
          all.map((r) => ({ ...withDishNames(r), orderCount: counts[r.id] ?? 0 })),
          sort,
          { globalRating },
        );
        total = ranked.length;
        items = ranked.slice(skip, skip + size).map(({ bayesian, score, ...r }) => ({
          ...r,
          rankingScore: Math.round(score * 1000) / 1000,
          weightedRating: Math.round(bayesian * 100) / 100,
        }));
      }

      return {
        items,
        pagination: {
          page,
          size,
          total,
          totalPages: Math.ceil(total / size),
        },
      };
    },

    // F-54 : tableau de bord restaurateur (commandes, chiffre d'affaires, plats les plus vendus).
    async getOwnedRestaurantStats(ownerId, id, period = {}) {
      await findOwned(ownerId, id, { id: true });
      const where = { restaurantId: id, ...periodWhere(period) };
      const revenueWhere = { ...where, status: { in: REVENUE_STATUSES } };
      const [byStatus, revenue, topDishes] = await Promise.all([
        database.order.groupBy({ by: ['status'], where, _count: { _all: true } }),
        database.order.aggregate({
          where: revenueWhere,
          _sum: { total: true, subtotal: true, discount: true, deliveryFee: true },
          _count: { _all: true },
          _avg: { total: true },
        }),
        database.orderItem.groupBy({
          by: ['dishId', 'name'],
          where: { order: revenueWhere },
          _sum: { quantity: true },
          orderBy: { _sum: { quantity: 'desc' } },
          take: 5,
        }),
      ]);
      const ordersByStatus = Object.fromEntries(byStatus.map((s) => [s.status, s._count._all]));
      return {
        period: { from: period.from ?? null, to: period.to ?? null },
        totalOrders: byStatus.reduce((sum, s) => sum + s._count._all, 0),
        paidOrders: revenue._count._all,
        ordersByStatus,
        revenue: revenue._sum.total ?? 0,
        netRevenue: (revenue._sum.subtotal ?? 0) - (revenue._sum.discount ?? 0),
        averageBasket: Math.round(revenue._avg.total ?? 0),
        topDishes: topDishes.map((d) => ({
          dishId: d.dishId,
          name: d.name,
          quantity: d._sum.quantity ?? 0,
        })),
      };
    },

    // Liste admin de tous les restaurants (F-52), filtrable par statut.
    async listAllRestaurants({ page = 1, size = 20, status, search } = {}) {
      const where = {
        ...(status && { status }),
        ...(search && { name: { contains: search, mode: 'insensitive' } }),
      };
      const [total, items] = await database.$transaction([
        database.restaurant.count({ where }),
        database.restaurant.findMany({
          where,
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          ...pageArgs({ page, size }),
          select: {
            ...managedRestaurantFields,
            owner: { select: { id: true, name: true, email: true, phone: true, status: true } },
          },
        }),
      ]);
      return paginated(items, total, { page, size });
    },
  };
}

const restaurantsService = createRestaurantsService();
export default restaurantsService;
export const {
  createRestaurant,
  getOwnedRestaurant,
  listOwnedRestaurants,
  listRestaurants,
  updateOwnedRestaurant,
} = restaurantsService;
