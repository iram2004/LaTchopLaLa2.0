// Module "promo" : verification d'un code promo par le client (F-23).
// La gestion (creation, modification, desactivation, liste) est dans le module admin (F-53).
import { Router } from 'express';
import { authenticate } from '../../core/middlewares/authenticate.js';
import { authorize } from '../../core/middlewares/authorize.js';
import { validate } from '../../core/middlewares/validate.js';
import { validatePromo } from './controller.js';
import { validatePromoSchema } from './schemas.js';

const router = Router();

router.post(
  '/promo-codes/validate',
  authenticate,
  authorize('CLIENT'),
  validate({ body: validatePromoSchema }),
  validatePromo,
);

export default router;
