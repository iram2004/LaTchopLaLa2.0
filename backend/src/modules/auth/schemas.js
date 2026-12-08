// Schemas Zod de validation des entrees du module "auth".
import { z } from 'zod';

const emailSchema = z
  .string()
  .trim()
  .email()
  .max(254)
  .transform((email) => email.toLowerCase());

const passwordSchema = z
  .string()
  .min(8)
  .max(128)
  .refine((password) => Buffer.byteLength(password, 'utf8') <= 72, {
    message: 'Le mot de passe ne doit pas depasser 72 octets',
  });

export const registerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: emailSchema,
  phone: z.string().trim().min(7).max(20),
  password: passwordSchema,
});

// F-04 : inscription professionnelle (restaurateur ou livreur).
export const registerPartnerSchema = registerSchema.extend({
  role: z.enum(['RESTAURATEUR', 'COURIER']),
  zone: z.string().trim().min(1).max(120).optional(),
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(1).max(4096),
});

export const logoutSchema = refreshSchema;

export const passwordResetRequestSchema = z.object({ email: emailSchema });

export const passwordResetCodeSchema = z.object({
  email: emailSchema,
  code: z.string().trim().regex(/^\d{6}$/, 'Le code contient 6 chiffres'),
});

export const passwordResetSchema = z.object({
  token: z.string().min(32).max(128),
  newPassword: passwordSchema,
});
