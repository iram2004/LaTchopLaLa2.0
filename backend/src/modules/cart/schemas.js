// Schemas Zod du module "cart" (F-20, F-21).
import { z } from 'zod';

const line = z
  .object({
    dishId: z.string().uuid(),
    quantity: z.number().int().min(1).max(99),
    optionIds: z.array(z.string().uuid()).max(20).optional(),
  })
  .strict();

// PUT /cart : remplace tout le contenu du panier.
export const putCartSchema = z
  .object({
    items: z.array(line).max(50),
    confirmReplace: z.boolean().optional(), // vide le panier d'un autre restaurant (F-21)
  })
  .strict();

export const addItemSchema = line.extend({ confirmReplace: z.boolean().optional() }).strict();

export const updateItemSchema = z.object({ quantity: z.number().int().min(1).max(99) }).strict();

export const itemIdParamsSchema = z.object({ id: z.string().uuid() });
