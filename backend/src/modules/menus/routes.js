// Module "menus" - proprietaire : A. Categories, plats (photo JPEG/PNG 2 Mo) et options (F-14, F-15).
// Le menu public est servi par GET /restaurants/:id/menu (module restaurants).
import { Router } from 'express';
import { authenticate } from '../../core/middlewares/authenticate.js';
import { authorize } from '../../core/middlewares/authorize.js';
import { uploadImage } from '../../core/middlewares/upload.js';
import { validate } from '../../core/middlewares/validate.js';
import * as controller from './controller.js';
import {
  categoryInputSchema,
  categoryUpdateSchema,
  dishInputSchema,
  dishUpdateSchema,
  idParamsSchema,
  optionInputSchema,
  optionUpdateSchema,
} from './schemas.js';

const router = Router();
const manager = [authenticate, authorize('RESTAURATEUR', 'ADMIN')];
const params = validate({ params: idParamsSchema });

// Categories
router.get('/restaurants/:id/categories', ...manager, params, controller.listCategories);
router.post(
  '/restaurants/:id/categories',
  ...manager,
  validate({ params: idParamsSchema, body: categoryInputSchema }),
  controller.createCategory,
);
router.patch(
  '/categories/:id',
  ...manager,
  validate({ params: idParamsSchema, body: categoryUpdateSchema }),
  controller.updateCategory,
);
router.delete('/categories/:id', ...manager, params, controller.deleteCategory);

// Plats (contrat III.6 : POST /restaurants/{id}/dishes ; PATCH /dishes/{id})
router.post(
  '/restaurants/:id/dishes',
  ...manager,
  validate({ params: idParamsSchema, body: dishInputSchema }),
  controller.createDish,
);
router.get('/dishes/:id', ...manager, params, controller.getDish);
router.patch(
  '/dishes/:id',
  ...manager,
  validate({ params: idParamsSchema, body: dishUpdateSchema }),
  controller.updateDish,
);
router.delete('/dishes/:id', ...manager, params, controller.deleteDish);
router.post(
  '/dishes/:id/photo',
  ...manager,
  params,
  uploadImage.single('photo'),
  controller.uploadDishPhoto,
);

// Options de plat (F-15)
router.post(
  '/dishes/:id/options',
  ...manager,
  validate({ params: idParamsSchema, body: optionInputSchema }),
  controller.createOption,
);
router.patch(
  '/dish-options/:id',
  ...manager,
  validate({ params: idParamsSchema, body: optionUpdateSchema }),
  controller.updateOption,
);
router.delete('/dish-options/:id', ...manager, params, controller.deleteOption);

export default router;
