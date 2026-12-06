// Module "orders" - proprietaire : A. F-22 a F-25, F-41, F-42, F-46 (historique), F-50.
import { Router } from 'express';
import { authenticate } from '../../core/middlewares/authenticate.js';
import { authorize } from '../../core/middlewares/authorize.js';
import { strictLimiter } from '../../core/middlewares/rateLimit.js';
import { validate } from '../../core/middlewares/validate.js';
import * as controller from './controller.js';
import {
  cancelOrderSchema,
  createOrderSchema,
  idParamsSchema,
  orderListQuerySchema,
  reorderSchema,
  updateStatusSchema,
} from './schemas.js';

const router = Router();
const params = validate({ params: idParamsSchema });

router.post(
  '/orders',
  authenticate,
  authorize('CLIENT'),
  strictLimiter,
  validate({ body: createOrderSchema }),
  controller.createOrder,
);
router.get(
  '/orders',
  authenticate,
  validate({ query: orderListQuerySchema }),
  controller.listOrders,
);
router.get('/orders/:id', authenticate, params, controller.getOrder);
router.get('/orders/:id/history', authenticate, params, controller.getHistory);
router.post(
  '/orders/:id/cancel',
  authenticate,
  authorize('CLIENT', 'ADMIN'),
  validate({ params: idParamsSchema, body: cancelOrderSchema }),
  controller.cancelOrder,
);
router.patch(
  '/orders/:id/status',
  authenticate,
  authorize('RESTAURATEUR', 'ADMIN'),
  validate({ params: idParamsSchema, body: updateStatusSchema }),
  controller.updateStatus,
);
router.post(
  '/orders/:id/reorder',
  authenticate,
  authorize('CLIENT'),
  validate({ params: idParamsSchema, body: reorderSchema }),
  controller.reorder,
);

export default router;
