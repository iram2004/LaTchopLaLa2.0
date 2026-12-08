import { z } from 'zod';

export const uuidSchema = z.string().uuid('UUID invalide');

const orderId = uuidSchema;

export const initiatePaymentSchema = z
  .object({
    orderId: orderId.optional(),
    commandeId: orderId.optional(),
  })
  .refine((data) => data.orderId ?? data.commandeId, {
    message: 'orderId (ou commandeId) requis',
    path: ['orderId'],
  })
  .transform((data) => ({ orderId: data.orderId ?? data.commandeId }));

export const orderIdParamsSchema = z.object({ orderId });

export const paymentIdParamsSchema = z.object({ id: orderId });

export const webhookSchema = z
  .object({
    externalRef: z.string().min(1),
    status: z.enum(['SUCCEEDED', 'FAILED', 'EXPIRED', 'CANCELLED']),
    amount: z.number().int().nonnegative(),
    currency: z.string().min(1),
    failureReason: z.string().max(200).optional(),
  })
  .passthrough();

// Paiement simule : la fausse page de paiement choisit l'issue (adaptateur mock uniquement).
export const mockConfirmSchema = z
  .object({
    externalRef: z.string().min(1).max(200),
    status: z.enum(['SUCCEEDED', 'FAILED']).default('SUCCEEDED'),
  })
  .strict();

// Mobile Money (Orange Money / MTN MoMo / simulateur) : jamais de code PIN dans la requete.
export const mobileMoneyPaymentSchema = z
  .object({
    orderId: uuidSchema,
    provider: z.enum(['orange', 'mtn', 'mock']),
    phoneNumber: z.string().trim().min(9).max(20),
    scenario: z
      .enum(['SUCCESS', 'FAILED', 'INSUFFICIENT_BALANCE', 'PENDING', 'EXPIRED', 'CANCELLED'])
      .optional(),
  })
  .strict();

// F-34 : historique des paiements filtrable par periode.
export const paymentListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  size: z.coerce.number().int().min(1).max(100).default(20),
  status: z
    .enum([
      'INITIATED',
      'PENDING',
      'SUCCEEDED',
      'FAILED',
      'EXPIRED',
      'CANCELLED',
      'PARTIALLY_REFUNDED',
      'REFUNDED',
    ])
    .optional(),
  restaurantId: uuidSchema.optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

// F-35 : reglages de la plateforme modifiables par l'administrateur.
export const settingsSchema = z
  .object({ cashOnDelivery: z.boolean().optional() })
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: 'Au moins un reglage doit etre fourni' });
