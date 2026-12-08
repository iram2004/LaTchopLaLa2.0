// FIGE apres le jour 1 matin : toute variable d'environnement passe par ce fichier.
import 'dotenv/config';
import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  DATABASE_URL: z.string().min(1),
  JWT_ACCESS_SECRET: z.string().min(16),
  JWT_REFRESH_SECRET: z.string().min(16),
  ACCESS_TOKEN_TTL: z.string().default('15m'),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().default(7),
  PAYMENT_PROVIDER: z.string().default('mock'),
  PAYMENT_WEBHOOK_SECRET: z.string().min(8),
  PAYMENT_CURRENCY: z.string().default('XAF'),
  // MOCK = simulateur Orange Money / MTN MoMo (aucun argent reel) ; LIVE = vrais operateurs
  // (adaptateurs a brancher : refusent les paiements tant qu'ils ne sont pas configures).
  PAYMENT_MODE: z.enum(['MOCK', 'LIVE']).default('MOCK'),
  FRONTEND_URL: z.string().default('http://localhost:5173'),
  SMTP_HOST: z.string().default('localhost'),
  SMTP_PORT: z.coerce.number().default(1025),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  MAIL_FROM: z.string().default('LaTchopLaLa <no-reply@latchoplala.local>'),
  // smtp = envoi reel ; log = e-mails journalises sans serveur SMTP (developpement)
  MAIL_TRANSPORT: z.enum(['smtp', 'log']).default('smtp'),
  UPLOAD_DIR: z.string().default('../uploads'),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  // eslint-disable-next-line no-console
  console.error("Variables d'environnement invalides :", parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
