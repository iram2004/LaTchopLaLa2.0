// Recherche cote client : un restaurant correspond si son NOM ou le nom d'un de ses PLATS
// contient le texte saisi (sans tenir compte des accents ni des majuscules).

export function normalizeText(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

export function matchesRestaurant(restaurant, query) {
  const needle = normalizeText(query);
  if (!needle) return true;
  return [restaurant.name, ...(restaurant.dishNames ?? [])].some((text) =>
    normalizeText(text).includes(needle),
  );
}

// Plat : correspond par son nom ou par le nom de son restaurant.
export function matchesDish(dish, query, restaurantName = '') {
  const needle = normalizeText(query);
  if (!needle) return true;
  return [dish.name, restaurantName].some((text) => normalizeText(text).includes(needle));
}

export function filterRestaurants(restaurants, query) {
  return restaurants.filter((restaurant) => matchesRestaurant(restaurant, query));
}
