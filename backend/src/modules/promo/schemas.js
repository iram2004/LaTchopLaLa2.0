// Schemas Zod du module "promo" (F-23).
import { z } from 'zod';

export const validatePromoSchema = z
  .object({
    code: z.string().trim().min(1).max(50),
    subtotal: z.number().int().min(0).optional(), // sinon : sous-total du panier
  })
  .strict();
