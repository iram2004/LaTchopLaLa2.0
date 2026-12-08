// Schemas Zod du module "reviews" (F-51).
import { z } from 'zod';
import { paginationQuery } from '../../core/pagination.js';

export const idParamsSchema = z.object({ id: z.string().uuid() });

export const createReviewSchema = z
  .object({
    rating: z.number().int().min(1).max(5),
    comment: z.string().trim().max(1000).optional(),
  })
  .strict();

export const updateReviewSchema = z
  .object({
    rating: z.number().int().min(1).max(5).optional(),
    comment: z.string().trim().max(1000).optional(),
  })
  .strict();

export const reviewListQuerySchema = z.object(paginationQuery);
