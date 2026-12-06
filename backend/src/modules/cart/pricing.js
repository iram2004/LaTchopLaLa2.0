// Calcul des prix cote serveur, partage par le panier et les commandes.
// Le client ne fixe jamais un prix : tout est recalcule depuis la base (cahier des charges III.7).
import { badRequest } from '../../core/errors.js';

export const optionsKeyOf = (optionIds = []) => [...new Set(optionIds)].sort().join(',');

// Prix unitaire = prix du plat + supplements des options choisies (F-15).
export function unitPriceOf(dish, options = []) {
  const total = dish.price + options.reduce((sum, o) => sum + o.priceDelta, 0);
  if (!Number.isInteger(total) || total < 0) throw badRequest('Prix invalide');
  return total;
}

// Resout les options choisies d'un plat ; refuse une option inconnue ou indisponible.
export function resolveOptions(dish, optionIds = []) {
  const ids = [...new Set(optionIds)];
  const byId = new Map((dish.options ?? []).map((o) => [o.id, o]));
  return ids.map((id) => {
    const option = byId.get(id);
    if (!option || !option.available) {
      throw badRequest(`Option indisponible pour le plat "${dish.name}"`, { optionId: id });
    }
    return option;
  });
}

// Remise d'un code promo sur le sous-total (jamais superieure au sous-total).
export function discountOf(promo, subtotal) {
  if (!promo) return 0;
  const raw =
    promo.type === 'PERCENT'
      ? Math.floor((subtotal * Math.min(promo.value, 100)) / 100)
      : promo.value;
  return Math.max(0, Math.min(raw, subtotal));
}

// Verifie qu'un code promo est utilisable maintenant (F-23) ; message explicite sinon.
export function assertPromoUsable(promo, now = new Date()) {
  if (!promo || !promo.active) throw badRequest('Code promo invalide ou desactive');
  if (promo.startsAt && promo.startsAt > now)
    throw badRequest("Ce code promo n'est pas encore valable");
  if (promo.endsAt && promo.endsAt < now) throw badRequest('Ce code promo a expire');
  if (
    promo.usageLimit !== null &&
    promo.usageLimit !== undefined &&
    promo.usedCount >= promo.usageLimit
  ) {
    throw badRequest("Ce code promo a atteint sa limite d'utilisation");
  }
}
