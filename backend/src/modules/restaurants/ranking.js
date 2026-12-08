// Classement dynamique des restaurants (popularite + evaluations), calcule cote serveur.
//
// Methode retenue (documentee dans docs/decisions/2026-12-08-audit-et-plan-evolutions.md) :
// 1. Note bayesienne : B = (v / (v + m)) * R + (m / (v + m)) * C
//    v = nombre d'avis du restaurant, R = sa note moyenne, C = note moyenne de tous les avis,
//    m = RATING_PRIOR_WEIGHT (5). Un restaurant avec 1 avis a 5/5 ne passe pas devant un
//    restaurant avec 80 avis a 4,7/5 : sa note est "tiree" vers la moyenne generale.
// 2. Popularite : P = log(1 + commandes) / log(1 + max des commandes), entre 0 et 1.
//    Le logarithme evite qu'un seul restaurant tres commande ecrase tous les autres.
// 3. Score final = 0,6 * (B / 5) + 0,4 * P.
import { ORDER_STATUS } from '../../core/constants/orderStatus.js';

export const RATING_PRIOR_WEIGHT = 5;
export const DEFAULT_GLOBAL_RATING = 3.5;
export const RATING_WEIGHT = 0.6;
export const POPULARITY_WEIGHT = 0.4;

// Commandes reellement passees : payees (ou a payer a la livraison et acceptees) et non
// annulees, refusees, remboursees ni en echec de paiement.
export const COUNTED_ORDER_STATUSES = [
  ORDER_STATUS.PAID,
  ORDER_STATUS.ACCEPTED,
  ORDER_STATUS.PREPARING,
  ORDER_STATUS.READY,
  ORDER_STATUS.DELIVERING,
  ORDER_STATUS.COLLECTED,
  ORDER_STATUS.DELIVERED,
];

export function bayesianRating({ avgRating = 0, ratingCount = 0 }, globalRating) {
  const v = ratingCount;
  const m = RATING_PRIOR_WEIGHT;
  return (v / (v + m)) * avgRating + (m / (v + m)) * globalRating;
}

export function popularity(orderCount, maxOrderCount) {
  if (!maxOrderCount) return 0;
  return Math.log1p(orderCount) / Math.log1p(maxOrderCount);
}

export function rankingScore(restaurant, { globalRating, maxOrderCount }) {
  const rating = bayesianRating(restaurant, globalRating) / 5;
  return (
    RATING_WEIGHT * rating +
    POPULARITY_WEIGHT * popularity(restaurant.orderCount ?? 0, maxOrderCount)
  );
}

const byName = (a, b) => a.name.localeCompare(b.name, 'fr') || a.id.localeCompare(b.id);

/**
 * Trie des restaurants (deja enrichis de orderCount) selon le critere demande.
 * @param {'popular'|'top_rated'|'recommended'} sort
 */
export function sortRestaurants(restaurants, sort, { globalRating }) {
  const maxOrderCount = Math.max(0, ...restaurants.map((r) => r.orderCount ?? 0));
  const context = { globalRating, maxOrderCount };
  const scored = restaurants.map((r) => ({
    ...r,
    bayesian: bayesianRating(r, globalRating),
    score: rankingScore(r, context),
  }));
  const comparators = {
    popular: (a, b) => b.orderCount - a.orderCount || b.bayesian - a.bayesian || byName(a, b),
    top_rated: (a, b) => b.bayesian - a.bayesian || b.ratingCount - a.ratingCount || byName(a, b),
    recommended: (a, b) => b.score - a.score || byName(a, b),
  };
  return scored.sort(comparators[sort] ?? comparators.recommended);
}

// Nombre de commandes comptees par restaurant : { [restaurantId]: count }.
export async function countOrdersByRestaurant(database, restaurantIds) {
  if (!restaurantIds.length) return {};
  const rows = await database.order.groupBy({
    by: ['restaurantId'],
    where: { restaurantId: { in: restaurantIds }, status: { in: COUNTED_ORDER_STATUSES } },
    _count: { _all: true },
  });
  return Object.fromEntries(rows.map((row) => [row.restaurantId, row._count._all]));
}

// Note moyenne de tous les avis de la plateforme (C de la formule bayesienne).
export async function globalAverageRating(database) {
  const agg = await database.review.aggregate({ _avg: { rating: true } });
  return agg._avg.rating ?? DEFAULT_GLOBAL_RATING;
}
