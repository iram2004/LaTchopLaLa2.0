import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AuthHeader, Footer } from './LandingPage.jsx';
import { Button } from '../../shared/components/Button.jsx';
import { Card } from '../../shared/components/Card.jsx';
import { EmptyState } from '../../shared/components/EmptyState.jsx';
import { Icon } from '../../shared/components/Icon.jsx';
import { SkeletonList } from '../../shared/components/Skeleton.jsx';
import { staggerProps } from '../../shared/components/stagger.js';
import '../client/client.css';
import { RestaurantCard } from '../../shared/components/RestaurantCard.jsx';
import { toRestaurantCard, useRestaurants } from '../../shared/utils/restaurants.js';

const PAGE_SIZE = 12;

function FilterSelect({ id, label, onChange, options, value }) {
  return (
    <label className="catalog-filter" htmlFor={id}>
      <span>{label}</span>
      <select id={id} onChange={onChange} value={value}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

// F-10 / F-11 : liste paginee des restaurants, recherche (nom, cuisine, plat) et filtres serveur.
export function CatalogPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [query, setQuery] = useState(searchParams.get('q') ?? '');
  const [debouncedQuery, setDebouncedQuery] = useState(query);
  const [cuisine, setCuisine] = useState(searchParams.get('cuisine') ?? '');
  const [maxPrice, setMaxPrice] = useState('');
  const [maxDeliveryTime, setMaxDeliveryTime] = useState('');
  const [minRating, setMinRating] = useState('');
  const [open, setOpen] = useState('true');
  const [sortBy, setSortBy] = useState('recommended');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query.trim()), 300);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    setPage(1);
  }, [debouncedQuery, cuisine, maxPrice, minRating, open]);

  const { items, pagination, loading, error } = useRestaurants({
    page,
    size: PAGE_SIZE,
    search: debouncedQuery || undefined,
    cuisine: cuisine || undefined,
    maxPrice: maxPrice || undefined,
    minRating: minRating || undefined,
    open,
  });

  const restaurants = useMemo(() => {
    const cards = items
      .map(toRestaurantCard)
      .filter((r) => !maxDeliveryTime || r.etaMaxMins <= Number(maxDeliveryTime));
    return cards.sort((first, second) => {
      if (sortBy === 'rating') return second.ratingValue - first.ratingValue;
      if (sortBy === 'delivery-time') return first.etaMaxMins - second.etaMaxMins;
      if (sortBy === 'fee') return first.deliveryFeeXaf - second.deliveryFeeXaf;
      return 0;
    });
  }, [items, maxDeliveryTime, sortBy]);

  function resetFilters() {
    setQuery('');
    setCuisine('');
    setMaxPrice('');
    setMaxDeliveryTime('');
    setMinRating('');
    setOpen('true');
    setSortBy('recommended');
  }

  function handleAuthClick(intent) {
    navigate(intent === 'signup' ? '/inscription' : '/connexion');
  }

  return (
    <>
      <AuthHeader
        onAuthClick={handleAuthClick}
        onQueryChange={setQuery}
        onSearchSubmit={({ query: searchQuery }) => setQuery(searchQuery)}
        query={query}
      />
      <main className="catalog-page lt-app lt-page">
        <section aria-labelledby="catalog-title" className="catalog-intro">
          <div className="page-container">
            <p className="catalog-intro__eyebrow">Les bonnes adresses près de vous</p>
            <h1 id="catalog-title">Explorez les restaurants</h1>
            <p>Découvrez les restaurants partenaires et choisissez ce qui vous fait envie.</p>
          </div>
        </section>

        <section aria-labelledby="catalog-results-title" className="catalog-content page-container">
          <div className="catalog-controls">
            <label className="catalog-search catalog-search--simple" htmlFor="catalog-search">
              <span className="sr-only">Rechercher un restaurant ou un plat</span>
              <Icon name="search" size={20} />
              <input
                autoComplete="off"
                id="catalog-search"
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Rechercher un restaurant ou un plat"
                type="search"
                value={query}
              />
            </label>

            <div aria-label="Filtres du catalogue" className="catalog-filters">
              <FilterSelect
                id="catalog-open"
                label="Disponibilité"
                onChange={(event) => setOpen(event.target.value)}
                options={[
                  { value: 'true', label: 'Ouverts maintenant' },
                  { value: 'all', label: 'Tous les restaurants' },
                ]}
                value={open}
              />
              <FilterSelect
                id="catalog-cuisine"
                label="Cuisine"
                onChange={(event) => setCuisine(event.target.value)}
                options={[
                  { value: '', label: 'Toutes les cuisines' },
                  { value: 'Camerounaise', label: 'Camerounaise' },
                  { value: 'Grillades', label: 'Grillades' },
                  { value: 'Fast-food', label: 'Fast-food' },
                  { value: 'Africaine', label: 'Africaine' },
                ]}
                value={cuisine}
              />
              <FilterSelect
                id="catalog-price"
                label="Budget maximum (plat)"
                onChange={(event) => setMaxPrice(event.target.value)}
                options={[
                  { value: '', label: 'Tous les budgets' },
                  { value: '1500', label: 'Jusqu’à 1 500 FCFA' },
                  { value: '2500', label: 'Jusqu’à 2 500 FCFA' },
                  { value: '3500', label: 'Jusqu’à 3 500 FCFA' },
                  { value: '5000', label: 'Jusqu’à 5 000 FCFA' },
                ]}
                value={maxPrice}
              />
              <FilterSelect
                id="catalog-delivery-time"
                label="Délai estimé"
                onChange={(event) => setMaxDeliveryTime(event.target.value)}
                options={[
                  { value: '', label: 'Tous les délais' },
                  { value: '30', label: 'Jusqu’à 30 min' },
                  { value: '40', label: 'Jusqu’à 40 min' },
                  { value: '60', label: 'Jusqu’à 60 min' },
                ]}
                value={maxDeliveryTime}
              />
              <FilterSelect
                id="catalog-rating"
                label="Note minimale"
                onChange={(event) => setMinRating(event.target.value)}
                options={[
                  { value: '', label: 'Toutes les notes' },
                  { value: '3', label: '3 et plus' },
                  { value: '4', label: '4 et plus' },
                  { value: '4.5', label: '4,5 et plus' },
                ]}
                value={minRating}
              />
            </div>
          </div>

          <div className="catalog-results-heading">
            <div>
              <p className="catalog-results-heading__eyebrow">Douala</p>
              <h2 id="catalog-results-title">Les restaurants à découvrir</h2>
            </div>
            <label className="catalog-sort" htmlFor="catalog-sort">
              <span>Trier par</span>
              <select
                id="catalog-sort"
                onChange={(event) => setSortBy(event.target.value)}
                value={sortBy}
              >
                <option value="recommended">Recommandés</option>
                <option value="rating">Meilleure note</option>
                <option value="delivery-time">Délai le plus court</option>
                <option value="fee">Frais de livraison</option>
              </select>
            </label>
          </div>

          <p aria-live="polite" className="catalog-result-count">
            {loading
              ? 'Chargement…'
              : `${pagination?.total ?? restaurants.length} ${
                  (pagination?.total ?? restaurants.length) === 1
                    ? 'restaurant trouvé'
                    : 'restaurants trouvés'
                }`}
          </p>

          {error && (
            <p className="restaurant-feedback restaurant-feedback--error" role="alert">
              {error}
            </p>
          )}

          {loading && <SkeletonList count={6} grid label="Chargement des restaurants…" media />}

          {!loading && restaurants.length > 0 && (
            <div className="restaurant-grid">
              {restaurants.map((restaurant, index) => (
                <Link
                  aria-label={`Voir le menu de ${restaurant.name}`}
                  className={`restaurant-card-link ${staggerProps(index).className}`}
                  key={restaurant.id}
                  style={staggerProps(index).style}
                  to={`/restaurants/${restaurant.id}`}
                >
                  <RestaurantCard restaurant={restaurant} />
                </Link>
              ))}
            </div>
          )}

          {!loading && !error && restaurants.length === 0 && (
            <Card panel>
              <EmptyState
                action={
                  <Button onClick={resetFilters} variant="secondary">
                    Effacer les filtres
                  </Button>
                }
                description="Essayez une autre recherche ou élargissez vos filtres."
                illustration="search"
                title="Aucun restaurant ne correspond à ces critères"
              />
            </Card>
          )}

          {pagination && pagination.totalPages > 1 && (
            <nav aria-label="Pagination" className="catalog-pagination">
              <Button disabled={page <= 1} onClick={() => setPage(page - 1)} variant="outline">
                Précédent
              </Button>
              <span>
                Page {page} sur {pagination.totalPages}
              </span>
              <Button
                disabled={page >= pagination.totalPages}
                onClick={() => setPage(page + 1)}
                variant="outline"
              >
                Suivant
              </Button>
            </nav>
          )}
        </section>
      </main>
      <Footer />
    </>
  );
}
