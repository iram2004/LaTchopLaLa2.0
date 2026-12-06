// Controleurs HTTP du module "admin" : lisent la requete, appellent le service, renvoient la reponse.
// Pas de logique metier ici. Toutes les erreurs sont passees au middleware via next(error).
// (A noter : le pasted nommait ce fichier admin.controleur.js ; la convention du repo est controller.js.)
import { sendWorkbook } from '../../core/excel.js';
import complaintsService from '../complaints/service.js';
import * as deliveriesService from '../deliveries/service.js';
import restaurantsService from '../restaurants/service.js';
import * as service from './service.js';

// --- F-04 : validation d'un compte professionnel ---------------------------

export async function validatePartner(req, res, next) {
  try {
    const result = await service.validatePartner(req.params.id, req.user?.id);
    return res.status(200).json(result);
  } catch (error) {
    return next(error);
  }
}

// --- F-52 : suspendre un compte professionnel ------------------------------

export async function suspendPartner(req, res, next) {
  try {
    const result = await service.suspendPartner(req.params.id, req.user?.id);
    return res.status(200).json(result);
  } catch (error) {
    return next(error);
  }
}

// --- F-52 : suppressions physiques securisees ------------------------------

export async function deletePartner(req, res, next) {
  try {
    const result = await service.deletePartner(req.params.id);
    return res.status(200).json(result);
  } catch (error) {
    return next(error);
  }
}

export async function deleteRestaurant(req, res, next) {
  try {
    const result = await service.deleteRestaurant(req.params.id);
    return res.status(200).json(result);
  } catch (error) {
    return next(error);
  }
}

export async function deleteReview(req, res, next) {
  try {
    const result = await service.deleteReview(req.params.id);
    return res.status(200).json(result);
  } catch (error) {
    return next(error);
  }
}

// --- F-44 : attribuer / reattribuer manuellement une course ----------------

export async function assignDelivery(req, res, next) {
  try {
    const result = await service.assignDelivery(req.params.id, req.body.courierId, req.user?.id);
    return res.status(200).json(result);
  } catch (error) {
    return next(error);
  }
}

// --- F-33 : remboursement total ou partiel ---------------------------------

export async function refundPayment(req, res, next) {
  try {
    const result = await service.refundPayment(req.params.id, req.body.amount, req.user?.id);
    return res.status(200).json(result);
  } catch (error) {
    return next(error);
  }
}

// --- F-23 / F-53 : codes promotionnels -------------------------------------

export async function createPromoCode(req, res, next) {
  try {
    const result = await service.createPromoCode(req.body);
    return res.status(200).json(result); // pasted : 200 (pas 201)
  } catch (error) {
    return next(error);
  }
}

export async function updatePromoCode(req, res, next) {
  try {
    const result = await service.updatePromoCode(req.params.id, req.body);
    return res.status(200).json(result);
  } catch (error) {
    return next(error);
  }
}

export async function deactivatePromoCode(req, res, next) {
  try {
    const result = await service.deactivatePromoCode(req.params.id);
    return res.status(200).json(result);
  } catch (error) {
    return next(error);
  }
}

// --- F-55 : tableau de bord administrateur ---------------------------------

export async function getStats(req, res, next) {
  try {
    const result = await service.getStats(req.query);
    return res.status(200).json(result);
  } catch (error) {
    return next(error);
  }
}

// --- F-56 : traitement des reclamations ------------------------------------

export async function updateComplaintStatus(req, res, next) {
  try {
    const result = await service.updateComplaintStatus(
      req.params.id,
      req.body.status,
      req.user?.id,
    );
    return res.status(200).json(result);
  } catch (error) {
    return next(error);
  }
}

// --- Listes, restaurants, exports --------------------------------------------

const handle =
  (operation, status = 200) =>
  async (req, res, next) => {
    try {
      return res.status(status).json(await operation(req));
    } catch (error) {
      return next(error);
    }
  };

export const listUsers = handle((req) => service.listUsers(req.query));
export const validateUser = handle((req) =>
  service.validatePartner(req.params.id, req.user.id, { anyRole: true }),
);
export const suspendUser = handle((req) =>
  service.suspendPartner(req.params.id, req.user.id, { anyRole: true }),
);
export const deleteUser = handle((req) => service.deletePartner(req.params.id, { anyRole: true }));

export const listRestaurants = handle((req) => restaurantsService.listAllRestaurants(req.query));
export const validateRestaurant = handle((req) =>
  service.setRestaurantStatus(req.params.id, 'ACTIVE'),
);
export const suspendRestaurant = handle((req) =>
  service.setRestaurantStatus(req.params.id, 'SUSPENDED'),
);

export const listPromoCodes = handle((req) => service.listPromoCodes(req.query));
export const listReviews = handle((req) => service.listReviews(req.query));
export const listComplaints = handle((req) =>
  complaintsService.listComplaints(req.user, req.query),
);
export const listDeliveries = handle((req) => deliveriesService.listAllDeliveries(req.query));
export const resetDeliveryCode = handle((req) =>
  deliveriesService.resetConfirmationCode(req.params.id),
);

export async function exportOrders(req, res, next) {
  try {
    const rows = await service.ordersForExport(req.query);
    return await sendWorkbook(res, 'commandes-latchoplala', [
      {
        name: 'Commandes',
        columns: [
          { header: 'Date', key: 'date', width: 22 },
          { header: 'Numero', key: 'number', width: 24 },
          { header: 'Statut', key: 'status' },
          { header: 'Mode', key: 'mode' },
          { header: 'Paiement', key: 'paymentMethod' },
          { header: 'Restaurant', key: 'restaurant', width: 26 },
          { header: 'Client', key: 'client', width: 24 },
          { header: 'E-mail client', key: 'clientEmail', width: 28 },
          { header: 'Telephone', key: 'clientPhone' },
          { header: 'Adresse', key: 'address', width: 40 },
          { header: 'Articles', key: 'items', width: 50 },
          { header: 'Sous-total (XAF)', key: 'subtotal' },
          { header: 'Frais de livraison (XAF)', key: 'deliveryFee' },
          { header: 'Remise (XAF)', key: 'discount' },
          { header: 'Code promo', key: 'promoCode' },
          { header: 'Total (XAF)', key: 'total' },
          { header: 'Livreur', key: 'courier', width: 22 },
          { header: 'Statut livraison', key: 'deliveryStatus' },
          { header: 'Motif de refus', key: 'refusalReason', width: 30 },
          { header: 'Note', key: 'note', width: 30 },
        ],
        rows,
      },
    ]);
  } catch (error) {
    return next(error);
  }
}
