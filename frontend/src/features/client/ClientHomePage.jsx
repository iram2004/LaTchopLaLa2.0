// Accueil personnalise du client connecte (distinct de l'accueil public des visiteurs) :
// acces rapides, restaurants recommandes / populaires / mieux notes, categories et plats.
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../app/providers.jsx';
import { api, formatXaf } from '../../shared/api/client.js';
import { EmptyState } from '../../shared/components/EmptyState.jsx';
import { Icon } from '../../shared/components/Icon.jsx';
import { SkeletonList } from '../../shared/components/Skeleton.jsx';
import { staggerProps } from '../../shared/components/stagger.js';
import { RestaurantCard } from '../../shared/components/RestaurantCard.jsx';
import { FINAL_FAILURE_STATUSES, ORDER_STATUS_LABELS } from '../../shared/constants/orderStatus.js';
import { toRestaurantCard, useRestaurants } from '../../shared/utils/restaurants.js';
import { filterRestaurants, matchesDish } from '../../shared/utils/search.js';
import { useCart } from '../cart/CartContext.jsx';
import { AuthHeader, Footer } from '../catalog/LandingPage.jsx';
import './client.css';

const SECTION_SIZE = 4;
const FINISHED = ['DELIVERED', ...FINAL_FAILURE_STATUSES];

function RestaurantSection({ id, title, subtitle, state, emptyText }) {
  const cards = useMemo(() => state.items.map(toRestaurantCard), [state.items]);
  return (
    <section aria-labelledby={id} className="client-home__section">
      <div className="client-home__section-head">
        <div>
          <h2 id={id}>{title}</h2>
          <p>{subtitle}</p>
        </div>
        <Link className="client-home__more" to="/restaurants">
          Tout voir <Icon name="arrowRight" size={16} />
        </Link>
      </div>
      {state.loading && <SkeletonList count={4} grid label="Chargement des restaurants…" media />}
      {state.error && <p className="client-home__muted">{state.error}</p>}
      {!state.loading && !state.error && cards.length === 0 && (
        <EmptyState
          description="Essayez un autre mot-clé ou parcourez tout le catalogue."
          illustration="search"
          title={emptyText ?? 'Aucun restaurant ouvert pour le moment.'}
        />
      )}
      <div className="restaurant-grid">
        {cards.map((restaurant, index) => (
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
    </section>
  );
}

// Plats disponibles des restaurants recommandes (menus publics reels, plats masques exclus).
function useAvailableDishes(restaurants) {
  const [dishes, setDishes] = useState([]);
  const ids = restaurants.map((r) => r.id).join(',');
  useEffect(() => {
    if (!ids) return undefined;
    let cancelled = false;
    Promise.all(ids.split(',').map((id) => api(`/restaurants/${id}/menu`).catch(() => null))).then(
      (menus) => {
        if (cancelled) return;
        const list = menus
          .filter(Boolean)
          .flatMap((menu) =>
            menu.categories.flatMap((category) =>
              category.dishes
                .filter((dish) => dish.available)
                .map((dish) => ({ ...dish, restaurant: menu.restaurant, category: category.name })),
            ),
          );
        setDishes(list);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [ids]);
  return dishes;
}

function useActiveOrder() {
  const [order, setOrder] = useState(null);
  useEffect(() => {
    let cancelled = false;
    api('/orders', { query: { size: 10 } })
      .then((data) => {
        if (!cancelled) setOrder(data.items.find((o) => !FINISHED.includes(o.status)) ?? null);
      })
      .catch(() => null);
    return () => {
      cancelled = true;
    };
  }, []);
  return order;
}

export function ClientHomePage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { itemCount } = useCart();
  const [query, setQuery] = useState('');
  const recommended = useRestaurants({ sort: 'recommended', size: SECTION_SIZE });
  const popular = useRestaurants({ sort: 'popular', size: SECTION_SIZE });
  const topRated = useRestaurants({ sort: 'top_rated', size: SECTION_SIZE });
  const all = useRestaurants({ size: 50 });
  // Plats des restaurants charges (12 au plus) : base de la recherche par nom de plat.
  const dishes = useAvailableDishes(all.items.slice(0, 12));
  const searching = query.trim().length > 0;
  // Recherche en direct (state + .filter()) : nom du restaurant OU nom d'un de ses plats.
  const matchingRestaurants = useMemo(
    () => ({ ...all, items: filterRestaurants(all.items, query) }),
    [all, query],
  );
  const matchingDishes = useMemo(
    () => dishes.filter((dish) => matchesDish(dish, query, dish.restaurant.name)),
    [dishes, query],
  );
  const shownDishes = searching ? matchingDishes : dishes.slice(0, 8);
  const activeOrder = useActiveOrder();
  const firstName = user?.name?.split(' ')[0] ?? '';

  const cuisines = useMemo(
    () => [...new Set(all.items.map((r) => r.cuisine).filter(Boolean))].sort(),
    [all.items],
  );

  function search(event) {
    event.preventDefault();
    const q = query.trim();
    navigate(q ? `/restaurants?q=${encodeURIComponent(q)}` : '/restaurants');
  }

  const shortcuts = [
    { to: '/cart', icon: 'cart', label: 'Mon panier', detail: `${itemCount} article(s)` },
    { to: '/commandes', icon: 'receipt', label: 'Mes commandes', detail: 'Historique' },
    {
      to: activeOrder ? `/commandes/${activeOrder.id}` : '/commandes',
      icon: 'truck',
      label: 'Suivi de commande',
      detail: activeOrder
        ? `${activeOrder.number} · ${ORDER_STATUS_LABELS[activeOrder.status] ?? activeOrder.status}`
        : 'Aucune commande en cours',
    },
    { to: '/profil', icon: 'shield', label: 'Mon profil', detail: 'Coordonnées et adresses' },
  ];

  return (
    <div className="site-shell lt-app">
      <AuthHeader
        onAuthClick={() => navigate('/connexion')}
        onQueryChange={setQuery}
        onSearchSubmit={({ query: q }) => navigate(`/restaurants?q=${encodeURIComponent(q)}`)}
        query={query}
      />
      <main className="client-home page-container lt-page">
        <section className="client-home__welcome" aria-labelledby="client-welcome">
          <div>
            <p className="client-home__eyebrow">Votre espace client</p>
            <h1 id="client-welcome">Bonjour {firstName}, on mange quoi aujourd’hui ?</h1>
          </div>
          <form className="catalog-search catalog-search--simple" onSubmit={search} role="search">
            <label className="sr-only" htmlFor="client-search">
              Rechercher un restaurant ou un plat
            </label>
            <Icon name="search" size={20} />
            <input
              autoComplete="off"
              id="client-search"
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Rechercher un plat, un restaurant..."
              type="search"
              value={query}
            />
          </form>
        </section>

        <nav aria-label="Accès rapides" className="client-home__shortcuts">
          {shortcuts.map((item, index) => (
            <Link
              className={`client-home__shortcut ${staggerProps(index).className}`}
              key={item.label}
              style={staggerProps(index).style}
              to={item.to}
            >
              <span aria-hidden="true" className="client-home__shortcut-icon">
                <Icon name={item.icon} size={22} />
              </span>
              <span>
                <strong>{item.label}</strong>
                <small>{item.detail}</small>
              </span>
            </Link>
          ))}
        </nav>

        {cuisines.length > 0 && (
          <section aria-labelledby="client-categories" className="client-home__section">
            <h2 id="client-categories">Catégories</h2>
            <div className="client-home__chips">
              {cuisines.map((cuisine) => (
                <Link key={cuisine} to={`/restaurants?cuisine=${encodeURIComponent(cuisine)}`}>
                  {cuisine}
                </Link>
              ))}
            </div>
          </section>
        )}

        {searching ? (
          <RestaurantSection
            emptyText={`Aucun restaurant ne correspond à « ${query.trim()} ».`}
            id="client-search-results"
            state={matchingRestaurants}
            subtitle="Restaurants dont le nom ou un plat correspond à votre recherche."
            title="Résultats de recherche"
          />
        ) : (
          <>
            <RestaurantSection
              id="client-recommended"
              state={recommended}
              subtitle="Le meilleur équilibre entre notes des clients et commandes."
              title="Recommandés pour vous"
            />
            <RestaurantSection
              id="client-popular"
              state={popular}
              subtitle="Les restaurants les plus commandés."
              title="Les plus populaires"
            />
            <RestaurantSection
              id="client-top-rated"
              state={topRated}
              subtitle="Les mieux notés par les clients (note pondérée par le nombre d’avis)."
              title="Les mieux notés"
            />
          </>
        )}

        {shownDishes.length > 0 && (
          <section aria-labelledby="client-dishes" className="client-home__section">
            <h2 id="client-dishes">{searching ? 'Plats correspondants' : 'Plats disponibles'}</h2>
            <div className="client-home__dishes">
              {shownDishes.map((dish, index) => (
                <Link
                  className={`client-home__dish ${staggerProps(index).className}`}
                  key={dish.id}
                  style={staggerProps(index).style}
                  to={`/restaurants/${dish.restaurant.id}`}
                >
                  <strong>{dish.name}</strong>
                  <small>
                    {dish.restaurant.name} · {dish.category}
                  </small>
                  <span>{formatXaf(dish.price)}</span>
                </Link>
              ))}
            </div>
          </section>
        )}
      </main>
      <Footer />
    </div>
  );
}
