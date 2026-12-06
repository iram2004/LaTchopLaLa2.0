// Module "admin" - proprietaire : B
// Chemins complets sous /api/v1. Prefixe /admin. Reserve au role ADMIN.
// Authentification + autorisation : middlewares core (PAS de verifierAdmin invente).
// NOTE : pas de router.use(authenticate...) global (sinon les routes inconnues renvoient 401
// au lieu de 404). Le garde admin est applique PAR ROUTE.
// Pasted naming equivalents : /partenaires, /livraisons, /remboursement, /reclamation...
// + routes FR (valider, attribuer...) ; la convention repo est anglais.
import { Router } from 'express';
import { authenticate } from '../../core/middlewares/authenticate.js';
import { authorize } from '../../core/middlewares/authorize.js';
import { validate } from '../../core/middlewares/validate.js';
import { ROLES } from '../../core/constants/roles.js';
import * as controller from './controller.js';
import {
  uuidParamsSchema,
  validatePartnerSchema,
  suspendPartnerSchema,
  deletePartnerSchema,
  deleteRestaurantSchema,
  deleteReviewSchema,
  assignDeliverySchema,
  refundSchema,
  promoCodeSchema,
  promoCodeUpdateSchema,
  promoCodeIdSchema,
  complaintStatusSchema,
  orderExportQuerySchema,
  periodQuerySchema,
  promoListQuerySchema,
  reviewListQuerySchema,
  userListQuerySchema,
} from './schemas.js';
import { adminRestaurantListQuerySchema } from '../restaurants/schemas.js';
import { adminDeliveryListQuerySchema } from '../deliveries/schemas.js';
import { complaintListQuerySchema } from '../complaints/schemas.js';

const router = Router();

// Toutes les routes du module admin exigent un admin authentifie.
const adminGuard = [authenticate, authorize(ROLES.ADMIN)];

// --- F-04 / F-52 : partenaires ---------------------------------------------

// F-04 : valider un compte professionnel (PENDING -> ACTIVE). Pas si deja actif.
router.patch(
  '/admin/partners/:id/validate',
  ...adminGuard,
  validate({ params: validatePartnerSchema }),
  controller.validatePartner,
);

// F-52 : suspendre un compte professionnel (-> SUSPENDED). Un compte suspendu ne se connecte plus.
router.patch(
  '/admin/partners/:id/suspend',
  ...adminGuard,
  validate({ params: suspendPartnerSchema }),
  controller.suspendPartner,
);

// F-52 : supprimer un compte (uniquement si aucune donnee liee ne bloque la FK).
router.delete(
  '/admin/partners/:id',
  ...adminGuard,
  validate({ params: deletePartnerSchema }),
  controller.deletePartner,
);

// --- F-52 : restaurants & avis ---------------------------------------------

router.delete(
  '/admin/restaurants/:id',
  ...adminGuard,
  validate({ params: deleteRestaurantSchema }),
  controller.deleteRestaurant,
);

// F-52 : supprimer un avis + recalcul de la note du restaurant.
router.delete(
  '/admin/reviews/:id',
  ...adminGuard,
  validate({ params: deleteReviewSchema }),
  controller.deleteReview,
);

// --- F-44 : attribution manuelle d'une course ------------------------------

router.post(
  '/admin/deliveries/:id/assign',
  ...adminGuard,
  validate({ params: uuidParamsSchema, body: assignDeliverySchema }),
  controller.assignDelivery,
);

// --- F-33 : remboursement total ou partiel ---------------------------------

router.post(
  '/admin/payments/:id/refund',
  ...adminGuard,
  validate({ params: uuidParamsSchema, body: refundSchema }),
  controller.refundPayment,
);

// --- F-23 / F-53 : codes promotionnels (PromoCode) --------------------------

router.post(
  '/admin/promo-codes',
  ...adminGuard,
  validate({ body: promoCodeSchema }),
  controller.createPromoCode,
);
router.patch(
  '/admin/promo-codes/:id',
  ...adminGuard,
  validate({ params: promoCodeIdSchema, body: promoCodeUpdateSchema }),
  controller.updatePromoCode,
);
router.patch(
  '/admin/promo-codes/:id/deactivate',
  ...adminGuard,
  validate({ params: promoCodeIdSchema }),
  controller.deactivatePromoCode,
);

// --- F-55 : tableau de bord administrateur ---------------------------------

router.get(
  '/admin/stats',
  ...adminGuard,
  validate({ query: periodQuerySchema }),
  controller.getStats,
);
router.get(
  '/admin/orders/export',
  ...adminGuard,
  validate({ query: orderExportQuerySchema }),
  controller.exportOrders,
);

// --- F-56 : traitement des reclamations ------------------------------------

router.patch(
  '/admin/complaints/:id/status',
  ...adminGuard,
  validate({ params: uuidParamsSchema, body: complaintStatusSchema }),
  controller.updateComplaintStatus,
);

// --- F-52 : tous les comptes (clients compris) ------------------------------

router.get(
  '/admin/users',
  ...adminGuard,
  validate({ query: userListQuerySchema }),
  controller.listUsers,
);
router.patch(
  '/admin/users/:id/validate',
  ...adminGuard,
  validate({ params: uuidParamsSchema }),
  controller.validateUser,
);
router.patch(
  '/admin/users/:id/suspend',
  ...adminGuard,
  validate({ params: uuidParamsSchema }),
  controller.suspendUser,
);
router.delete(
  '/admin/users/:id',
  ...adminGuard,
  validate({ params: uuidParamsSchema }),
  controller.deleteUser,
);

// --- F-13 / F-52 : restaurants (un restaurant n'est visible qu'une fois valide) -----

router.get(
  '/admin/restaurants',
  ...adminGuard,
  validate({ query: adminRestaurantListQuerySchema }),
  controller.listRestaurants,
);
router.patch(
  '/admin/restaurants/:id/validate',
  ...adminGuard,
  validate({ params: uuidParamsSchema }),
  controller.validateRestaurant,
);
router.patch(
  '/admin/restaurants/:id/suspend',
  ...adminGuard,
  validate({ params: uuidParamsSchema }),
  controller.suspendRestaurant,
);

// --- Listes de supervision ---------------------------------------------------

router.get(
  '/admin/promo-codes',
  ...adminGuard,
  validate({ query: promoListQuerySchema }),
  controller.listPromoCodes,
);
router.get(
  '/admin/reviews',
  ...adminGuard,
  validate({ query: reviewListQuerySchema }),
  controller.listReviews,
);
router.get(
  '/admin/complaints',
  ...adminGuard,
  validate({ query: complaintListQuerySchema }),
  controller.listComplaints,
);
router.get(
  '/admin/deliveries',
  ...adminGuard,
  validate({ query: adminDeliveryListQuerySchema }),
  controller.listDeliveries,
);
router.post(
  '/admin/deliveries/:id/reset-code',
  ...adminGuard,
  validate({ params: uuidParamsSchema }),
  controller.resetDeliveryCode,
);

export default router;
