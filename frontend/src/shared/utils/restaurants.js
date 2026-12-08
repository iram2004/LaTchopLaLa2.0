// Adaptation des restaurants de l'API vers le format des cartes de la maquette.
import { useEffect, useState } from 'react';
import { api, formatXaf } from '../api/client.js';

// Illustrations par defaut quand le restaurateur n'a pas encore ajoute de photo.
const fallbackImages = [
  'https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=960&q=80',
  'https://images.unsplash.com/photo-1555939594-58d7cb561ad1?auto=format&fit=crop&w=960&q=80',
  'https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=960&q=80',
  'https://images.unsplash.com/photo-1512058564366-18510be2db19?auto=format&fit=crop&w=960&q=80',
];

export function restaurantImage(restaurant) {
  if (restaurant?.photo) return restaurant.photo;
  const key = String(restaurant?.id ?? restaurant?.name ?? '');
  const index = [...key].reduce((sum, char) => sum + char.charCodeAt(0), 0);
  return fallbackImages[index % fallbackImages.length];
}

export function formatRating(value) {
  return value ? Number(value).toFixed(1).replace('.', ',') : 'Nouveau';
}

export function toRestaurantCard(restaurant) {
  return {
    id: restaurant.id,
    name: restaurant.name,
    city: restaurant.deliveryZone ?? 'Douala',
    category: restaurant.cuisine ?? 'Cuisine',
    tags: [restaurant.cuisine].filter(Boolean),
    rating: formatRating(restaurant.avgRating),
    ratingValue: Number(restaurant.avgRating ?? 0),
    ratingCount: restaurant.ratingCount ?? 0,
    orderCount: restaurant.orderCount ?? 0,
    dishNames: restaurant.dishNames ?? [],
    eta: restaurant.estimatedMins ? `${restaurant.estimatedMins} min` : 'Délai à confirmer',
    etaMaxMins: restaurant.estimatedMins ?? 0,
    deliveryFee: `Livraison ${formatXaf(restaurant.deliveryFee)}`,
    deliveryFeeXaf: restaurant.deliveryFee ?? 0,
    priceFrom: restaurant.isOpen === false ? 'Fermé actuellement' : 'Ouvert',
    isOpen: restaurant.isOpen !== false,
    promotion: '',
    image: restaurantImage(restaurant),
    imageAlt: `Photo du restaurant ${restaurant.name}`,
  };
}

// Charge la liste publique paginee (F-10, F-11) avec recherche et filtres serveur.
export function useRestaurants(query) {
  const [state, setState] = useState({ items: [], pagination: null, loading: true, error: '' });
  const key = JSON.stringify(query ?? {});

  useEffect(() => {
    let cancelled = false;
    setState((current) => ({ ...current, loading: true, error: '' }));
    api('/restaurants', { query: JSON.parse(key) })
      .then((data) => {
        if (!cancelled) {
          setState({ items: data.items, pagination: data.pagination, loading: false, error: '' });
        }
      })
      .catch((error) => {
        if (!cancelled)
          setState({ items: [], pagination: null, loading: false, error: error.message });
      });
    return () => {
      cancelled = true;
    };
  }, [key]);

  return state;
}

// Les horaires sont stockes en JSON (objet) : { text } ou { lundi: '10h-22h', ... }.
export function formatOpeningHours(value) {
  if (!value) return '';
  if (typeof value === 'string') return value;
  if (typeof value.text === 'string') return value.text;
  return Object.entries(value)
    .map(([day, hours]) => `${day} : ${hours}`)
    .join(' · ');
}
