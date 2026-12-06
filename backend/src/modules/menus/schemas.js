// Schemas Zod du module "menus" : categories, plats et options (F-14, F-15).
import { z } from 'zod';

const uuid = z.string().uuid();
const nonEmpty = (v) => Object.keys(v).length > 0;
const atLeastOne = { message: 'Au moins un champ doit etre fourni' };

export const idParamsSchema = z.object({ id: uuid });

export const categoryInputSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    position: z.number().int().min(0).max(1000).optional(),
  })
  .strict();

export const categoryUpdateSchema = categoryInputSchema
  .partial()
  .strict()
  .refine(nonEmpty, atLeastOne);

// Les champs multipart arrivent en chaine : coercition pour prix et booleens.
const boolish = z.union([z.boolean(), z.enum(['true', 'false']).transform((v) => v === 'true')]);

const dishFields = {
  categoryId: uuid,
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(1000).nullable(),
  price: z.coerce.number().int().min(0).max(10_000_000),
  available: boolish,
  hidden: boolish,
};

export const dishInputSchema = z
  .object({
    categoryId: dishFields.categoryId,
    name: dishFields.name,
    description: dishFields.description.optional(),
    price: dishFields.price,
    available: dishFields.available.optional(),
    hidden: dishFields.hidden.optional(),
  })
  .strict();

export const dishUpdateSchema = z
  .object(Object.fromEntries(Object.entries(dishFields).map(([k, v]) => [k, v.optional()])))
  .strict()
  .refine(nonEmpty, atLeastOne);

export const optionInputSchema = z
  .object({
    groupName: z.string().trim().min(1).max(60).optional(),
    name: z.string().trim().min(1).max(80),
    priceDelta: z.number().int().min(0).max(1_000_000).optional(),
    available: z.boolean().optional(),
  })
  .strict();

export const optionUpdateSchema = optionInputSchema.partial().strict().refine(nonEmpty, atLeastOne);
