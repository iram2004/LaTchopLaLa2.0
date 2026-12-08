// Schemas Zod de validation des entrees du module "restaurants".
import { z } from 'zod';
import { paginationQuery, periodQuery } from '../../core/pagination.js';

export const restaurantListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    size: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().trim().min(1).max(100).optional(),
    cuisine: z.string().trim().min(1).max(50).optional(),
    minRating: z.coerce.number().min(0).max(5).optional(),
    minPrice: z.coerce.number().int().min(0).optional(),
    maxPrice: z.coerce.number().int().min(0).optional(),
    // F-11 : filtre d'ouverture optionnel (true par defaut, all = ouverts et fermes)
    open: z.enum(['true', 'false', 'all']).optional(),
    // Classement : name (defaut), popular (commandes), top_rated (note bayesienne), recommended
    sort: z.enum(['name', 'popular', 'top_rated', 'recommended']).optional(),
  })
  .refine(
    ({ minPrice, maxPrice }) =>
      minPrice === undefined || maxPrice === undefined || minPrice <= maxPrice,
    { path: ['maxPrice'], message: 'maxPrice doit etre superieur ou egal a minPrice' },
  );

const restaurantFields = {
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(2000).nullable(),
  cuisine: z.string().trim().max(80).nullable(),
  photo: z.string().trim().max(2048).nullable(),
  openingHours: z.record(z.unknown()).nullable(),
  deliveryZone: z.string().trim().max(120).nullable(),
  deliveryFee: z.number().int().min(0),
  estimatedMins: z.number().int().min(1).max(1440),
};

export const restaurantIdParamsSchema = z.object({ id: z.string().uuid() });

export const createRestaurantSchema = z
  .object({
    name: restaurantFields.name,
    description: restaurantFields.description.optional(),
    cuisine: restaurantFields.cuisine.optional(),
    photo: restaurantFields.photo.optional(),
    openingHours: restaurantFields.openingHours.optional(),
    deliveryZone: restaurantFields.deliveryZone.optional(),
    deliveryFee: restaurantFields.deliveryFee.optional(),
    estimatedMins: restaurantFields.estimatedMins.optional(),
  })
  .strict();

export const updateRestaurantSchema = z
  .object({
    name: restaurantFields.name.optional(),
    description: restaurantFields.description.optional(),
    cuisine: restaurantFields.cuisine.optional(),
    photo: restaurantFields.photo.optional(),
    openingHours: restaurantFields.openingHours.optional(),
    deliveryZone: restaurantFields.deliveryZone.optional(),
    deliveryFee: restaurantFields.deliveryFee.optional(),
    estimatedMins: restaurantFields.estimatedMins.optional(),
    isOpen: z.boolean().optional(),
  })
  .strict()
  .refine((input) => Object.keys(input).length > 0, {
    message: 'Au moins un champ doit etre fourni',
  });

export const periodQuerySchema = z.object(periodQuery);

export const adminRestaurantListQuerySchema = z.object({
  ...paginationQuery,
  status: z.enum(['PENDING', 'ACTIVE', 'SUSPENDED']).optional(),
  search: z.string().trim().min(1).max(100).optional(),
});
