// Schemas Zod du module "users" : profil et carnet d'adresses (F-05).
import { z } from 'zod';

export const idParamsSchema = z.object({ id: z.string().uuid() });

export const updateProfileSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    phone: z.string().trim().min(7).max(20).optional(),
    zone: z.string().trim().min(1).max(120).nullable().optional(), // livreur uniquement
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: 'Au moins un champ doit etre fourni' });

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1).max(128),
    newPassword: z
      .string()
      .min(8)
      .max(128)
      .refine((p) => Buffer.byteLength(p, 'utf8') <= 72, {
        message: 'Le mot de passe ne doit pas depasser 72 octets',
      }),
  })
  .strict();

const addressFields = {
  label: z.string().trim().max(60).nullable(),
  street: z.string().trim().min(2).max(200),
  district: z.string().trim().max(120).nullable(),
  city: z.string().trim().min(2).max(120),
  latitude: z.number().min(-90).max(90).nullable(),
  longitude: z.number().min(-180).max(180).nullable(),
  isDefault: z.boolean(),
};

export const addressInputSchema = z
  .object({
    label: addressFields.label.optional(),
    street: addressFields.street,
    district: addressFields.district.optional(),
    city: addressFields.city,
    latitude: addressFields.latitude.optional(),
    longitude: addressFields.longitude.optional(),
    isDefault: addressFields.isDefault.optional(),
  })
  .strict();

export const addressUpdateSchema = z
  .object(Object.fromEntries(Object.entries(addressFields).map(([k, v]) => [k, v.optional()])))
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: 'Au moins un champ doit etre fourni' });
