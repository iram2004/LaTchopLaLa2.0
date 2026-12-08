// Module "restaurants" - proprietaire : A
// Declarer ici les chemins complets (ex. router.get('/restaurants/...', ...)), voir docs/openapi/paths/.
import { Router } from 'express';
import { authenticate, optionalAuthenticate } from '../../core/middlewares/authenticate.js';
import { authorize } from '../../core/middlewares/authorize.js';
import { uploadImage } from '../../core/middlewares/upload.js';
import { validate } from '../../core/middlewares/validate.js';
import * as controller from './controller.js';
import {
  createRestaurantSchema,
  periodQuerySchema,
  restaurantIdParamsSchema,
  restaurantListQuerySchema,
  updateRestaurantSchema,
} from './schemas.js';

const router = Router();
const owner = [authenticate, authorize('RESTAURATEUR')];

router.get(
  '/restaurants',
  validate({ query: restaurantListQuerySchema }),
  controller.listRestaurants,
);
router.get('/restaurants/mine', ...owner, controller.listOwnedRestaurants);
router.get(
  '/restaurants/mine/:id',
  ...owner,
  validate({ params: restaurantIdParamsSchema }),
  controller.getOwnedRestaurant,
);
router.post(
  '/restaurants',
  ...owner,
  uploadImage.single('photo'), // multipart facultatif : JSON avec URL "photo" reste accepte
  validate({ body: createRestaurantSchema }),
  controller.createRestaurant,
);

// F-12 : fiche et menu publics (le proprietaire voit aussi un restaurant non encore valide).
router.get(
  '/restaurants/:id',
  optionalAuthenticate,
  validate({ params: restaurantIdParamsSchema }),
  controller.getRestaurant,
);
router.get(
  '/restaurants/:id/menu',
  optionalAuthenticate,
  validate({ params: restaurantIdParamsSchema }),
  controller.getMenu,
);

router.patch(
  '/restaurants/:id',
  ...owner,
  validate({ params: restaurantIdParamsSchema, body: updateRestaurantSchema }),
  controller.updateOwnedRestaurant,
);
router.post(
  '/restaurants/:id/photo',
  ...owner,
  validate({ params: restaurantIdParamsSchema }),
  uploadImage.single('photo'),
  controller.uploadPhoto,
);

// F-54 : tableau de bord restaurateur, filtrable par periode (?from=&to=).
router.get(
  '/restaurants/:id/stats',
  ...owner,
  validate({ params: restaurantIdParamsSchema, query: periodQuerySchema }),
  controller.getStats,
);

export default router;
