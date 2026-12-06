// Schemas Zod du module "orders" (F-22 a F-25, F-41, F-42, F-50).
import { z } from 'zod';
import { paginationQuery, periodQuery } from '../../core/pagination.js';

const uuid = z.string().uuid();

export const idParamsSchema = z.object({ id: uuid });

const inlineAddress = z
  .object({
    label: z.string().trim().max(60).optional(),
    street: z.string().trim().min(2).max(200),
    district: z.string().trim().max(120).optional(),
    city: z.string().trim().min(2).max(120),
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
  })
  .strict();

// La commande est construite depuis le panier du client : aucun prix n'est accepte en entree.
export const createOrderSchema = z
  .object({
    mode: z.enum(['DELIVERY', 'PICKUP']),
    addressId: uuid.optional(),
    address: inlineAddress.optional(),
    saveAddress: z.boolean().optional(),
    note: z.string().trim().max(500).optional(),
    promoCode: z.string().trim().min(1).max(50).optional(),
    paymentMethod: z.enum(['ONLINE', 'CASH']).default('ONLINE'),
  })
  .strict()
  .refine((o) => o.mode === 'PICKUP' || o.addressId || o.address, {
    path: ['address'],
    message: 'Adresse de livraison obligatoire en mode livraison',
  });

// Statuts que le restaurateur pose lui-meme ; DELIVERING/DELIVERED passent par le livreur.
export const updateStatusSchema = z
  .object({
    status: z.enum(['ACCEPTED', 'REFUSED', 'PREPARING', 'READY', 'COLLECTED']),
    reason: z.string().trim().min(3).max(500).optional(),
  })
  .strict()
  .refine((o) => o.status !== 'REFUSED' || o.reason, {
    path: ['reason'],
    message: 'Le motif du refus est obligatoire',
  });

export const cancelOrderSchema = z
  .object({ reason: z.string().trim().max(500).optional() })
  .strict()
  .optional()
  .transform((v) => v ?? {});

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

const statusList = z
  .string()
  .transform((v) =>
    v
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  )
  .pipe(z.array(z.enum(ORDER_STATUSES)).min(1));

export const orderListQuerySchema = z.object({
  ...paginationQuery,
  ...periodQuery,
  status: statusList.optional(),
  restaurantId: uuid.optional(),
  search: z.string().trim().min(1).max(50).optional(), // numero de commande
});

export const reorderSchema = z
  .object({ confirmReplace: z.boolean().optional() })
  .strict()
  .optional()
  .transform((v) => v ?? {});
