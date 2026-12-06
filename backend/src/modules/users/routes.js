// Module "users" : profil et adresses de livraison (F-05).
import { Router } from 'express';
import { authenticate } from '../../core/middlewares/authenticate.js';
import { validate } from '../../core/middlewares/validate.js';
import * as controller from './controller.js';
import {
  addressInputSchema,
  addressUpdateSchema,
  changePasswordSchema,
  idParamsSchema,
  updateProfileSchema,
} from './schemas.js';

const router = Router();

router.get('/users/me', authenticate, controller.getProfile);
router.patch(
  '/users/me',
  authenticate,
  validate({ body: updateProfileSchema }),
  controller.updateProfile,
);
router.patch(
  '/users/me/password',
  authenticate,
  validate({ body: changePasswordSchema }),
  controller.changePassword,
);

router.get('/users/me/addresses', authenticate, controller.listAddresses);
router.post(
  '/users/me/addresses',
  authenticate,
  validate({ body: addressInputSchema }),
  controller.createAddress,
);
router.patch(
  '/users/me/addresses/:id',
  authenticate,
  validate({ params: idParamsSchema, body: addressUpdateSchema }),
  controller.updateAddress,
);
router.patch(
  '/users/me/addresses/:id/default',
  authenticate,
  validate({ params: idParamsSchema }),
  controller.setDefaultAddress,
);
router.delete(
  '/users/me/addresses/:id',
  authenticate,
  validate({ params: idParamsSchema }),
  controller.deleteAddress,
);

export default router;
