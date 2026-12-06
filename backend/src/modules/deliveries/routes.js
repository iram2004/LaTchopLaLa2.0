// Module "deliveries" - proprietaire : B. F-43 a F-46.
// Authentification + autorisation : middlewares core. Garde PAR ROUTE (pas de router.use global).
// Les anciennes routes francaises (/statut, /valider, /suivi) sont conservees a cote des routes
// anglaises du contrat III.6.
import { Router } from 'express';
import { authenticate } from '../../core/middlewares/authenticate.js';
import { authorize } from '../../core/middlewares/authorize.js';
import { validate } from '../../core/middlewares/validate.js';
import { ROLES } from '../../core/constants/roles.js';
import * as controller from './controller.js';
import {
  availabilitySchema,
  deliveryIdParamsSchema,
  deliveryListQuerySchema,
  locationSchema,
  updateStatusSchema,
  validateDeliverySchema,
} from './schemas.js';

const router = Router();
const courier = [authenticate, authorize(ROLES.COURIER)];
const params = validate({ params: deliveryIdParamsSchema });

// Disponibilite du livreur (seuls les livreurs disponibles sont alertes)
router.patch(
  '/deliveries/availability',
  ...courier,
  validate({ body: availabilitySchema }),
  controller.setAvailability,
);

// F-43 : courses disponibles de la zone, acceptation atomique (premier qui accepte)
router.get(
  '/deliveries/available',
  ...courier,
  validate({ query: deliveryListQuerySchema }),
  controller.listAvailable,
);
router.get(
  '/deliveries/mine',
  ...courier,
  validate({ query: deliveryListQuerySchema }),
  controller.listMine,
);
router.post('/deliveries/:id/accept', ...courier, params, controller.accept);

// F-45 : statuts intermediaires (PICKED_UP seulement quand la commande est prete, puis DELIVERING)
const status = [
  ...courier,
  validate({ params: deliveryIdParamsSchema, body: updateStatusSchema }),
  controller.updateStatus,
];
router.patch('/deliveries/:id/status', ...status);
router.patch('/deliveries/:id/statut', ...status);

// F-45 : livraison confirmee par le code a 4 chiffres (5 essais maximum)
const confirm = [
  ...courier,
  validate({ params: deliveryIdParamsSchema, body: validateDeliverySchema }),
  controller.validateDelivery,
];
router.post('/deliveries/:id/confirm', ...confirm);
router.post('/deliveries/:id/valider', ...confirm);

// F-46 : position du livreur et suivi (client proprietaire / livreur assigne / admin)
router.patch(
  '/deliveries/:id/location',
  ...courier,
  validate({ params: deliveryIdParamsSchema, body: locationSchema }),
  controller.updateLocation,
);
router.get('/deliveries/:id/tracking', authenticate, params, controller.getTracking);
router.get('/deliveries/:id/suivi', authenticate, params, controller.getTracking);

export default router;
