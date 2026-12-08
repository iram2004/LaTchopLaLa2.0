// Module "auth" - proprietaire : A
// Declarer ici les chemins complets (ex. router.get('/auth/...', ...)), voir docs/openapi/paths/.
import { Router } from 'express';
import { authenticate } from '../../core/middlewares/authenticate.js';
import { strictLimiter } from '../../core/middlewares/rateLimit.js';
import { validate } from '../../core/middlewares/validate.js';
import {
  login,
  logout,
  me,
  refresh,
  register,
  registerPartner,
  requestPasswordReset,
  resetPassword,
  verifyPasswordResetCode,
} from './controller.js';
import {
  loginSchema,
  logoutSchema,
  passwordResetCodeSchema,
  passwordResetRequestSchema,
  passwordResetSchema,
  refreshSchema,
  registerPartnerSchema,
  registerSchema,
} from './schemas.js';

const router = Router();

router.post('/auth/register', strictLimiter, validate({ body: registerSchema }), register);
router.post(
  '/auth/register/partner',
  strictLimiter,
  validate({ body: registerPartnerSchema }),
  registerPartner,
);
router.get('/auth/me', authenticate, me);
router.post('/auth/login', strictLimiter, validate({ body: loginSchema }), login);
router.post('/auth/refresh', strictLimiter, validate({ body: refreshSchema }), refresh);
router.post('/auth/logout', strictLimiter, validate({ body: logoutSchema }), logout);
router.post(
  '/auth/forgot-password',
  strictLimiter,
  validate({ body: passwordResetRequestSchema }),
  requestPasswordReset,
);
router.post(
  '/auth/forgot-password/verify',
  strictLimiter,
  validate({ body: passwordResetCodeSchema }),
  verifyPasswordResetCode,
);
router.post(
  '/auth/reset-password',
  strictLimiter,
  validate({ body: passwordResetSchema }),
  resetPassword,
);

export default router;
