import { Router } from 'express';
import { authenticate, authenticateSse } from '../../core/middlewares/authenticate.js';
import { validate } from '../../core/middlewares/validate.js';
import * as controller from './controller.js';
import { notificationIdParamsSchema, notificationListQuerySchema } from './schemas.js';

const router = Router();

// F-40 : flux SSE. EventSource ne peut pas envoyer Authorization : jeton accepte en ?token=.
router.get('/notifications/stream', authenticateSse, controller.streamNotifications);
router.get('/events', authenticateSse, controller.streamNotifications); // alias du contrat III.6

router.get(
  '/notifications',
  authenticate,
  validate({ query: notificationListQuerySchema }),
  controller.list,
);
router.patch('/notifications/read-all', authenticate, controller.markAllAsRead);

const markRead = [
  authenticate,
  validate({ params: notificationIdParamsSchema }),
  controller.markAsRead,
];
router.patch('/notifications/:id/read', ...markRead);
router.patch('/notifications/:id/lire', ...markRead); // ancienne route conservee

export default router;
