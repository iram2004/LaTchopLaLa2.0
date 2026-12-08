// Module "payments" - proprietaire : B. F-30 a F-35.
import { Router } from 'express';
import { authenticate } from '../../core/middlewares/authenticate.js';
import { authorize } from '../../core/middlewares/authorize.js';
import { validate } from '../../core/middlewares/validate.js';
import * as controller from './controller.js';
import {
  initiatePaymentSchema,
  mobileMoneyPaymentSchema,
  mockConfirmSchema,
  orderIdParamsSchema,
  paymentIdParamsSchema,
  paymentListQuerySchema,
  settingsSchema,
} from './schemas.js';

const router = Router();
const finance = [authenticate, authorize('ADMIN', 'RESTAURATEUR')];

// F-30 : initiation (ancienne route francaise conservee + route du contrat III.6)
router.post(
  '/payments/initier',
  authenticate,
  authorize('CLIENT'),
  validate({ body: initiatePaymentSchema }),
  controller.initiatePayment,
);
router.post(
  '/orders/:orderId/payment',
  authenticate,
  authorize('CLIENT'),
  validate({ params: orderIdParamsSchema }),
  controller.initiatePayment,
);

// F-31 : webhook signe (HMAC) et idempotent
router.post('/payments/webhook', controller.webhook);

// Adaptateur simule : issue du paiement choisie sur la fausse page de paiement
router.post(
  '/payments/mock/confirm',
  authenticate,
  authorize('CLIENT'),
  validate({ body: mockConfirmSchema }),
  controller.confirmMockPayment,
);

// F-34 : historique, sommes dues par restaurant, export Excel
router.get(
  '/payments',
  ...finance,
  validate({ query: paymentListQuerySchema }),
  controller.listPayments,
);
router.get(
  '/payments/dues',
  ...finance,
  validate({ query: paymentListQuerySchema }),
  controller.getDues,
);
router.get(
  '/payments/export',
  ...finance,
  validate({ query: paymentListQuerySchema }),
  controller.exportPayments,
);

// Mobile Money (Orange Money / MTN MoMo) : simulateur en PAYMENT_MODE=MOCK.
// Declarees APRES /payments/dues et /payments/export pour ne pas les masquer.
const client = [authenticate, authorize('CLIENT')];
const anyRole = [authenticate, authorize('CLIENT', 'RESTAURATEUR', 'ADMIN')];
const byId = validate({ params: paymentIdParamsSchema });
router.get('/payments/config', controller.paymentConfig);
router.post(
  '/payments',
  ...client,
  validate({ body: mobileMoneyPaymentSchema }),
  controller.createMobileMoneyPayment,
);
router.get('/payments/:id', ...anyRole, byId, controller.getMobileMoneyPayment);
router.get('/payments/:id/status', ...anyRole, byId, controller.getMobileMoneyPaymentStatus);
router.post('/payments/:id/confirm', ...client, byId, controller.confirmMobileMoneyPayment);
router.post('/payments/:id/cancel', ...client, byId, controller.cancelMobileMoneyPayment);

// F-35 : reglages publics (paiement a la livraison active ?) et modification par l'admin
router.get('/settings', controller.readSettings);
router.put(
  '/admin/settings',
  authenticate,
  authorize('ADMIN'),
  validate({ body: settingsSchema }),
  controller.writeSettings,
);

export default router;
