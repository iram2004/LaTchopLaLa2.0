import { sendWorkbook } from '../../core/excel.js';
import * as service from './service.js';
import * as mobileMoney from './mobileMoney.service.js';
import { getSettings, updateSettings } from './settings.js';

export async function initiatePayment(req, res, next) {
  try {
    const orderId = req.body?.orderId ?? req.params.orderId;
    const result = await service.initiatePayment(orderId, req.user?.id);
    return res.status(201).json(result);
  } catch (error) {
    return next(error);
  }
}

export async function webhook(req, res, next) {
  try {
    const rawBody = req.rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}), 'utf8');
    const result = await service.processWebhook(rawBody, req.headers);
    return res.status(200).json(result);
  } catch (error) {
    return next(error);
  }
}

const handle =
  (operation, status = 200) =>
  async (req, res, next) => {
    try {
      return res.status(status).json(await operation(req));
    } catch (error) {
      return next(error);
    }
  };

export const confirmMockPayment = handle((req) => service.confirmMockPayment(req.body, req.user));
export const createMobileMoneyPayment = handle(
  (req) => mobileMoney.createMobileMoneyPayment(req.user, req.body),
  201,
);
export const getMobileMoneyPayment = handle((req) =>
  mobileMoney.getMobileMoneyPayment(req.params.id, req.user),
);
export const getMobileMoneyPaymentStatus = handle((req) =>
  mobileMoney.getMobileMoneyPaymentStatus(req.params.id, req.user),
);
export const confirmMobileMoneyPayment = handle((req) =>
  mobileMoney.confirmMobileMoneyPayment(req.params.id, req.user),
);
export const cancelMobileMoneyPayment = handle((req) =>
  mobileMoney.cancelMobileMoneyPayment(req.params.id, req.user),
);
export const paymentConfig = handle(() => mobileMoney.paymentConfig());
export const listPayments = handle((req) => service.listPayments(req.user, req.query));
export const getDues = handle((req) => service.getDues(req.user, req.query));
export const readSettings = handle(() => getSettings());
export const writeSettings = handle((req) => updateSettings(req.body));

export async function exportPayments(req, res, next) {
  try {
    const rows = await service.paymentsForExport(req.user, req.query);
    return await sendWorkbook(res, 'paiements-latchoplala', [
      {
        name: 'Paiements',
        columns: [
          { header: 'Date', key: 'date', width: 22 },
          { header: 'Commande', key: 'orderNumber', width: 24 },
          { header: 'Restaurant', key: 'restaurant', width: 26 },
          { header: 'Mode', key: 'method' },
          { header: 'Prestataire', key: 'provider' },
          { header: 'Reference', key: 'reference', width: 44 },
          { header: 'Montant (XAF)', key: 'amount' },
          { header: 'Rembourse (XAF)', key: 'refunded' },
          { header: 'Devise', key: 'currency', width: 10 },
          { header: 'Statut', key: 'status' },
        ],
        rows,
      },
    ]);
  } catch (error) {
    return next(error);
  }
}
