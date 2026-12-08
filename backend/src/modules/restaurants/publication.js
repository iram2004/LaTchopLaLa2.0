// Publication automatique d'un restaurant (sans action de l'administrateur).
// Un restaurant devient visible (ACTIVE) des que :
//   1. le compte du restaurateur est valide (User.status = ACTIVE) ;
//   2. le restaurant n'est pas suspendu par l'administrateur (status != SUSPENDED) ;
//   3. il propose au moins un plat disponible et non masque.
// Sinon il repasse en PENDING (masque du catalogue). SUSPENDED n'est jamais modifie ici :
// seule l'administration leve une suspension. Le restaurateur garde la main sur Ouvert/Ferme.
import { prisma } from '../../core/prisma.js';

export function publicationChecklist({ ownerActive, suspended, availableDishes }) {
  return {
    ownerValidated: Boolean(ownerActive),
    notSuspended: !suspended,
    hasAvailableDish: availableDishes > 0,
    publishable: Boolean(ownerActive) && !suspended && availableDishes > 0,
  };
}

export async function syncRestaurantPublication(database, restaurantId) {
  const db = database ?? prisma;
  const restaurant = await db.restaurant.findUnique({
    where: { id: restaurantId },
    select: { id: true, status: true, owner: { select: { status: true } } },
  });
  if (!restaurant || restaurant.status === 'SUSPENDED') return restaurant?.status ?? null;

  const availableDishes = await db.dish.count({
    where: { available: true, hidden: false, category: { restaurantId } },
  });
  const { publishable } = publicationChecklist({
    ownerActive: restaurant.owner?.status === 'ACTIVE',
    suspended: false,
    availableDishes,
  });
  const target = publishable ? 'ACTIVE' : 'PENDING';
  if (target !== restaurant.status) {
    await db.restaurant.update({ where: { id: restaurantId }, data: { status: target } });
  }
  return target;
}

// Apres validation ou suspension d'un compte restaurateur : resynchronise tous ses restaurants.
export async function syncOwnerRestaurants(database, ownerId) {
  const db = database ?? prisma;
  const restaurants = await db.restaurant.findMany({ where: { ownerId }, select: { id: true } });
  for (const { id } of restaurants) {
    await syncRestaurantPublication(db, id);
  }
}
