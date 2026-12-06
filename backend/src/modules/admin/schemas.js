// Schemas Zod de validation des entrees du module "admin".
// Enums Prisma reels (backend/prisma/schema/) et constantes core : aucune valeur inventee.
import { z } from 'zod';

const uuid = z.string().uuid();

// Parametre de route standard : :id
export const uuidParamsSchema = z.object({ id: uuid });

// F-04 : valider un compte professionnel (RESTAURATEUR / COURIER).
// Pasted naming equivalent : validerPartenaireSchema.
export const validatePartnerSchema = z.object({ id: uuid });

// F-52 : suspendre un compte professionnel.
export const suspendPartnerSchema = z.object({ id: uuid });

// F-52 : suppression physique securisee (refusee si des dependances FK existent).
export const deletePartnerSchema = z.object({ id: uuid });
export const deleteRestaurantSchema = z.object({ id: uuid });
export const deleteReviewSchema = z.object({ id: uuid });

// F-44 : attribuer ou reattribuer manuellement une course a un livreur.
// Pasted naming equivalent : attribuerCourseSchema.
export const assignDeliverySchema = z.object({ courierId: uuid });

// F-33 : declencher un remboursement total ou partiel.
// amount : entier XAF > 0 ; absent = remboursement total du reste du.
// Pasted naming equivalent : remboursementSchema.
export const refundSchema = z.object({ amount: z.number().int().positive().optional() });

// F-23 / F-53 : codes promotionnels (modele Prisma PromoCode).
// Pasted naming equivalent : codePromoSchema.
export const promoCodeSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1)
    .max(50)
    .transform((s) => s.toUpperCase()),
  type: z.enum(['PERCENT', 'FIXED']),
  value: z.number().int().min(0),
  startsAt: z.string().datetime().optional(),
  endsAt: z.string().datetime().optional(),
  usageLimit: z.number().int().positive().optional(),
  active: z.boolean().optional(),
});

// Modification partielle d'un code promo. Unicite du code re-verifiee en base.
export const promoCodeUpdateSchema = promoCodeSchema.partial();

// Desactiver un code promo (active = false). Pas de suppression physique.
export const promoCodeIdSchema = z.object({ id: uuid });

// F-56 : traiter une reclamation. Reclamation reelle = modele Complaint.
// Complaint.status : String OPEN | IN_PROGRESS | CLOSED (pas d'enum Prisma).
// Pasted naming equivalent : reclamationSchema.
export const complaintStatusSchema = z.object({
  status: z.enum(['OPEN', 'IN_PROGRESS', 'CLOSED']),
});

// --- Listes paginees (F-52, F-53, F-51, F-44) ---------------------------------
const page = z.coerce.number().int().min(1).default(1);
const size = z.coerce.number().int().min(1).max(100).default(20);
const boolQuery = z
  .enum(['true', 'false'])
  .transform((v) => v === 'true')
  .optional();
const ORDER_STATUSES = [
  'PENDING_PAYMENT',
  'PAID',
  'ACCEPTED',
  'PREPARING',
  'READY',
  'DELIVERING',
  'COLLECTED',
  'DELIVERED',
  'PAYMENT_FAILED',
  'CANCELLED',
  'REFUSED',
  'REFUNDED',
];

export const periodQuerySchema = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

export const userListQuerySchema = z.object({
  page,
  size,
  role: z.enum(['CLIENT', 'RESTAURATEUR', 'COURIER', 'ADMIN']).optional(),
  status: z.enum(['ACTIVE', 'PENDING', 'SUSPENDED']).optional(),
  search: z.string().trim().min(1).max(100).optional(),
});

export const promoListQuerySchema = z.object({ page, size, active: boolQuery });

export const reviewListQuerySchema = z.object({ page, size, restaurantId: uuid.optional() });

export const orderExportQuerySchema = periodQuerySchema.extend({
  status: z
    .string()
    .transform((v) =>
      v
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    )
    .pipe(z.array(z.enum(ORDER_STATUSES)).min(1))
    .optional(),
  restaurantId: uuid.optional(),
});
