// Module "complaints" : reclamations des clients et echange avec l'administration (F-56).
import { Router } from 'express';
import { authenticate } from '../../core/middlewares/authenticate.js';
import { authorize } from '../../core/middlewares/authorize.js';
import { validate } from '../../core/middlewares/validate.js';
import * as controller from './controller.js';
import {
  complaintListQuerySchema,
  createComplaintSchema,
  idParamsSchema,
  messageSchema,
  orderComplaintSchema,
} from './schemas.js';

const router = Router();
const members = [authenticate, authorize('CLIENT', 'ADMIN')];

router.post(
  '/complaints',
  authenticate,
  authorize('CLIENT'),
  validate({ body: createComplaintSchema }),
  controller.createComplaint,
);
router.post(
  '/orders/:id/complaints',
  authenticate,
  authorize('CLIENT'),
  validate({ params: idParamsSchema, body: orderComplaintSchema }),
  controller.createOrderComplaint,
);
router.get(
  '/complaints',
  ...members,
  validate({ query: complaintListQuerySchema }),
  controller.listComplaints,
);
router.get(
  '/complaints/:id',
  ...members,
  validate({ params: idParamsSchema }),
  controller.getComplaint,
);
router.post(
  '/complaints/:id/messages',
  ...members,
  validate({ params: idParamsSchema, body: messageSchema }),
  controller.addMessage,
);

export default router;
