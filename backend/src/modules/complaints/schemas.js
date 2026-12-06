// Schemas Zod du module "complaints" (F-56).
import { z } from 'zod';
import { paginationQuery } from '../../core/pagination.js';

const uuid = z.string().uuid();

export const idParamsSchema = z.object({ id: uuid });

export const createComplaintSchema = z
  .object({
    orderId: uuid,
    message: z.string().trim().min(5).max(2000),
  })
  .strict();

export const orderComplaintSchema = createComplaintSchema.omit({ orderId: true });

export const messageSchema = z.object({ content: z.string().trim().min(1).max(2000) }).strict();

export const complaintListQuerySchema = z.object({
  ...paginationQuery,
  status: z.enum(['OPEN', 'IN_PROGRESS', 'CLOSED']).optional(),
});
