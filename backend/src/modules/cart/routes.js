// Module "cart" - proprietaire : A. Panier conserve apres deconnexion (F-20), un seul restaurant (F-21).
import { Router } from 'express';
import { authenticate } from '../../core/middlewares/authenticate.js';
import { authorize } from '../../core/middlewares/authorize.js';
import { validate } from '../../core/middlewares/validate.js';
import * as controller from './controller.js';
import { addItemSchema, itemIdParamsSchema, putCartSchema, updateItemSchema } from './schemas.js';

const router = Router();
const client = [authenticate, authorize('CLIENT')];

router.get('/cart', ...client, controller.getCart);
router.put('/cart', ...client, validate({ body: putCartSchema }), controller.replaceCart);
router.delete('/cart', ...client, controller.clearCart);
router.post('/cart/items', ...client, validate({ body: addItemSchema }), controller.addItem);
router.patch(
  '/cart/items/:id',
  ...client,
  validate({ params: itemIdParamsSchema, body: updateItemSchema }),
  controller.updateItem,
);
router.delete(
  '/cart/items/:id',
  ...client,
  validate({ params: itemIdParamsSchema }),
  controller.removeItem,
);

export default router;
