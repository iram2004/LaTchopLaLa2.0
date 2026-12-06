import { z } from 'zod';
import { paginationQuery } from '../../core/pagination.js';

export const notificationIdParamsSchema = z.object({
  id: z.string().uuid('UUID invalide'),
});

export const notificationListQuerySchema = z.object({
  ...paginationQuery,
  unread: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});
