// Schemas Zod de validation des entrees du module "deliveries".
import { z } from 'zod';

export const uuidSchema = z.string().uuid('UUID invalide');

export const deliveryIdParamsSchema = z.object({ id: uuidSchema });

// Statuts canoniques (enum Prisma DeliveryStatus reel).
export const DELIVERY_STATUS = Object.freeze({
  AVAILABLE: 'AVAILABLE',
  ACCEPTED: 'ACCEPTED',
  PICKED_UP: 'PICKED_UP',
  DELIVERING: 'DELIVERING',
  DELIVERED: 'DELIVERED',
});

// Alias FR acceptes en entree, normalises vers le statut canonique (aucun statut invente).
const PICKED_UP_VALUES = [DELIVERY_STATUS.PICKED_UP, 'RECUPEREE'];
const DELIVERING_VALUES = [DELIVERY_STATUS.DELIVERING, 'EN_COURS'];

// F-45 : statuts intermediaires que le livreur peut poser lui-meme.
// Le statut final (DELIVERED / LIVREE) exige la confirmation par code a 4 chiffres
// via POST /deliveries/:id/valider (jamais via PATCH /statut).
const COURIER_SETTABLE_VALUES = [...PICKED_UP_VALUES, ...DELIVERING_VALUES];

export const updateStatusSchema = z
  .object({
    // Nom de champ canonique (repo) + alias FR.
    status: z.enum(COURIER_SETTABLE_VALUES).optional(),
    statut: z.enum(COURIER_SETTABLE_VALUES).optional(),
  })
  .refine((data) => data.status ?? data.statut, {
    message: 'statut requis',
    path: ['statut'],
  })
  .transform((data) => {
    const raw = data.status ?? data.statut;
    const targetStatus = PICKED_UP_VALUES.includes(raw)
      ? DELIVERY_STATUS.PICKED_UP
      : DELIVERY_STATUS.DELIVERING;
    return { targetStatus };
  });

// Code de confirmation a 4 chiffres (F-45).
const confirmationCodeSchema = z.string().regex(/^\d{4}$/, 'Code de confirmation invalide');

export const validateDeliverySchema = z
  .object({
    codeConfirmation: confirmationCodeSchema.optional(),
    confirmationCode: confirmationCodeSchema.optional(),
    cashCollected: z.boolean().optional(), // F-35 : encaissement confirme par le livreur
  })
  .refine((data) => data.codeConfirmation ?? data.confirmationCode, {
    message: 'codeConfirmation requis',
    path: ['codeConfirmation'],
  })
  .transform((data) => ({
    confirmationCode: data.codeConfirmation ?? data.confirmationCode,
    ...(data.cashCollected !== undefined && { cashCollected: data.cashCollected }),
  }));

export const availabilitySchema = z.object({ isAvailable: z.boolean() }).strict();

export const locationSchema = z
  .object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) })
  .strict();

const pagination = {
  page: z.coerce.number().int().min(1).default(1),
  size: z.coerce.number().int().min(1).max(100).default(20),
};

export const deliveryListQuerySchema = z.object({
  ...pagination,
  active: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});

export const adminDeliveryListQuerySchema = z.object({
  ...pagination,
  status: z.enum(['AVAILABLE', 'ACCEPTED', 'PICKED_UP', 'DELIVERING', 'DELIVERED']).optional(),
  unassigned: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});
