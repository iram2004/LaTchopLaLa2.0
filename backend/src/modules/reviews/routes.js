// Module "reviews" - proprietaire : A. F-51 (suppression par l'admin : module admin).
import { Router } from 'express';
import { authenticate } from '../../core/middlewares/authenticate.js';
import { authorize } from '../../core/middlewares/authorize.js';
import { validate } from '../../core/middlewares/validate.js';
import * as controller from './controller.js';
import { createReviewSchema, idParamsSchema, reviewListQuerySchema } from './schemas.js';

const router = Router();

router.post(
  '/orders/:id/review',
  authenticate,
  authorize('CLIENT'),
  validate({ params: idParamsSchema, body: createReviewSchema }),
  controller.createReview,
);
router.get(
  '/orders/:id/review',
  authenticate,
  validate({ params: idParamsSchema }),
  controller.getOrderReview,
);
router.get(
  '/restaurants/:id/reviews',
  validate({ params: idParamsSchema, query: reviewListQuerySchema }),
  controller.listRestaurantReviews,
);

export default router;
