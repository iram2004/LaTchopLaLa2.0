// Controleurs HTTP du module "deliveries" : lisent la requete, appellent le service, renvoient la reponse.
// Pas de logique metier ici.
import * as service from './service.js';

// F-45 : le livreur passe la livraison a RECUPEREE / PICKED_UP, puis EN_COURS / DELIVERING.
export async function updateStatus(req, res, next) {
  try {
    const result = await service.updateDeliveryStatus(
      req.params.id,
      req.user?.id,
      req.body.targetStatus,
    );
    return res.status(200).json(result);
  } catch (error) {
    return next(error);
  }
}

// F-45 : validation de la livraison par code a 4 chiffres.
export async function validateDelivery(req, res, next) {
  try {
    const result = await service.validateDelivery(
      req.params.id,
      req.user?.id,
      req.body.confirmationCode,
      { cashCollected: req.body.cashCollected },
    );
    return res.status(200).json(result);
  } catch (error) {
    return next(error);
  }
}

// F-46 : suivi (statut temps reel + historique).
export async function getTracking(req, res, next) {
  try {
    const result = await service.getDeliveryTracking(req.params.id, req.user);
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

export const setAvailability = handle((req) =>
  service.setAvailability(req.user.id, req.body.isAvailable),
);
export const listAvailable = handle((req) =>
  service.listAvailableDeliveries(req.user.id, req.query),
);
export const accept = handle((req) => service.acceptDelivery(req.params.id, req.user.id));
export const listMine = handle((req) => service.listMyDeliveries(req.user.id, req.query));
export const updateLocation = handle((req) =>
  service.updateLocation(req.params.id, req.user.id, req.body),
);
