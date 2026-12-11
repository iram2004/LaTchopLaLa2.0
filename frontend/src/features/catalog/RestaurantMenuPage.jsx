import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { AuthHeader, Footer } from './LandingPage.jsx';
import { DishImage } from '../../shared/components/DishImage.jsx';
import { matchesDish, normalizeText } from '../../shared/utils/search.js';
import { useCart } from '../cart/CartContext.jsx';
import { useAuth } from '../../app/providers.jsx';
import { api, formatDateTime, formatXaf } from '../../shared/api/client.js';
import { Button } from '../../shared/components/Button.jsx';
import { AnimatedCheck } from '../../shared/components/AnimatedCheck.jsx';
import { Card } from '../../shared/components/Card.jsx';
import { EmptyState } from '../../shared/components/EmptyState.jsx';
import { Icon } from '../../shared/components/Icon.jsx';
import { RestaurantImage } from '../../shared/components/RestaurantImage.jsx';
import { SkeletonList } from '../../shared/components/Skeleton.jsx';
import { staggerProps } from '../../shared/components/stagger.js';
import '../client/client.css';
import {
  formatOpeningHours,
  formatRating,
  restaurantImage,
} from '../../shared/utils/restaurants.js';

function groupOptions(options = []) {
  const groups = new Map();
  options.forEach((option) => {
    const name = option.groupName || 'Options';
    groups.set(name, [...(groups.get(name) ?? []), option]);
  });
  return [...groups.entries()];
}

function DishCustomization({ dish, restaurantOpen, onAdd }) {
  const [quantity, setQuantity] = useState(1);
  const [selected, setSelected] = useState([]);
  const [replacement, setReplacement] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [busy, setBusy] = useState(false);

  const unitPrice =
    dish.price +
    (dish.options ?? [])
      .filter((option) => selected.includes(option.id))
      .reduce((sum, option) => sum + option.priceDelta, 0);

  function toggleOption(id) {
    setSelected((current) =>
      current.includes(id) ? current.filter((value) => value !== id) : [...current, id],
    );
  }

  async function addToCart(confirmReplace = false) {
    setBusy(true);
    setFeedback(null);
    try {
      const result = await onAdd(
        { dishId: dish.id, quantity, optionIds: selected },
        confirmReplace,
      );
      if (result.status === 'replace-required') {
        setReplacement(result.currentRestaurant?.name ?? 'un autre restaurant');
      } else if (result.status === 'added') {
        setReplacement(null);
        setFeedback({
          kind: 'success',
          text: `${quantity} × ${dish.name} ajouté${quantity > 1 ? 's' : ''} au panier.`,
        });
      }
    } catch (error) {
      setFeedback({ kind: 'error', text: error.message });
    } finally {
      setBusy(false);
    }
  }

  const unavailable = !dish.available || !restaurantOpen;

  return (
    <details className="menu-dish__customization">
      <summary className="button button--outline menu-dish__button">
        {unavailable ? 'Indisponible' : 'Ajouter'}
      </summary>
      <div className="menu-dish__customization-content">
        {groupOptions(dish.options).map(([groupName, options]) => (
          <fieldset className="dish-customization__options" key={groupName}>
            <legend>{groupName}</legend>
            {options.map((option) => (
              <label className="dish-customization__option" key={option.id}>
                <input
                  checked={selected.includes(option.id)}
                  onChange={() => toggleOption(option.id)}
                  type="checkbox"
                />
                <span>{option.name}</span>
                {option.priceDelta > 0 && <small>+ {formatXaf(option.priceDelta)}</small>}
              </label>
            ))}
          </fieldset>
        ))}

        <div className="dish-customization__quantity">
          <span>Quantité</span>
          <div aria-label="Quantité choisie" className="quantity-control">
            <button
              aria-label="Retirer une unité"
              disabled={quantity <= 1}
              onClick={() => setQuantity((current) => Math.max(1, current - 1))}
              type="button"
            >
              −
            </button>
            <output aria-live="polite">{quantity}</output>
            <button
              aria-label="Ajouter une unité"
              disabled={quantity >= 99}
              onClick={() => setQuantity((current) => Math.min(99, current + 1))}
              type="button"
            >
              +
            </button>
          </div>
        </div>

        {replacement && (
          <div aria-live="assertive" className="cart-replacement">
            <strong>Votre panier contient des plats de {replacement}.</strong>
            <p>
              Un panier ne contient qu’un seul restaurant. Pour ajouter ce plat, il faut le vider.
            </p>
            <div className="cart-replacement__actions">
              <Button onClick={() => setReplacement(null)} variant="outline">
                Garder mon panier
              </Button>
              <Button disabled={busy} onClick={() => addToCart(true)}>
                Vider et ajouter
              </Button>
            </div>
          </div>
        )}

        {feedback && (
          <p
            aria-live="polite"
            className={`dish-customization__feedback${feedback.kind === 'error' ? ' is-error' : ''}`}
            role={feedback.kind === 'error' ? 'alert' : 'status'}
          >
            {feedback.kind === 'success' && <AnimatedCheck size={20} />}
            {feedback.text}
            {feedback.kind === 'success' && (
              <>
                {' '}
                <Link to="/cart">Voir le panier</Link>
              </>
            )}
          </p>
        )}
        <Button disabled={unavailable} loading={busy} onClick={() => addToCart(false)}>
          {unavailable
            ? restaurantOpen
              ? 'Plat indisponible'
              : 'Restaurant fermé'
            : `Ajouter · ${formatXaf(unitPrice * quantity)}`}
        </Button>
      </div>
    </details>
  );
}

// F-12 : menu detaille groupe par categorie, plats indisponibles signales.
export function RestaurantMenuPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { restaurantId } = useParams();
  const { user } = useAuth();
  const { addItem } = useCart();
  const [menu, setMenu] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([
      api(`/restaurants/${restaurantId}/menu`),
      api(`/restaurants/${restaurantId}/reviews`, { query: { size: 5 } }).catch(() => ({
        items: [],
      })),
    ])
      .then(([menuData, reviewData]) => {
        if (cancelled) return;
        setMenu(menuData);
        setReviews(reviewData.items ?? []);
        setError('');
      })
      .catch((err) => !cancelled && setError(err.status === 404 ? '' : err.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [restaurantId]);

  const restaurant = menu?.restaurant;
  const categories = useMemo(
    () => (menu?.categories ?? []).filter((category) => category.dishes.length > 0),
    [menu],
  );
  // Recherche de la navbar (state + .filter()) : plats dont le nom correspond ;
  // si le nom du restaurant correspond, toute la carte reste affichee.
  const searching = normalizeText(query).length > 0;
  const visibleCategories = useMemo(
    () =>
      categories
        .map((category) => ({
          ...category,
          dishes: category.dishes.filter((dish) =>
            matchesDish(dish, query, menu?.restaurant?.name),
          ),
        }))
        .filter((category) => category.dishes.length > 0),
    [categories, query, menu],
  );

  function handleAuthClick(intent) {
    navigate(intent === 'signup' ? '/inscription' : '/connexion');
  }

  async function handleAddItem(line, confirmReplace) {
    if (!user) {
      navigate('/connexion', { state: { from: location.pathname } });
      return { status: 'login-required' };
    }
    if (user.role !== 'CLIENT') {
      throw new Error('Seul un compte client peut commander.');
    }
    return addItem(line, { confirmReplace });
  }

  return (
    <>
      <AuthHeader
        onAuthClick={handleAuthClick}
        onQueryChange={setQuery}
        onSearchSubmit={({ query: searchQuery }) => setQuery(searchQuery)}
        query={query}
      />
      <main className="restaurant-detail-page lt-app lt-page">
        <div className="page-container restaurant-detail__container">
          <nav aria-label="Fil d’Ariane" className="restaurant-breadcrumb">
            <Link to="/restaurants">Restaurants</Link>
            <span aria-hidden="true">/</span>
            <span>{restaurant?.name ?? (loading ? 'Chargement…' : 'Restaurant introuvable')}</span>
          </nav>

          {loading && <SkeletonList count={3} label="Chargement du menu…" media />}
          {error && (
            <p className="restaurant-feedback restaurant-feedback--error" role="alert">
              {error}
            </p>
          )}

          {!loading && restaurant && (
            <>
              <header className="restaurant-detail__hero">
                <RestaurantImage
                  alt={`Photo du restaurant ${restaurant.name}`}
                  className="restaurant-detail__image"
                  decoding="async"
                  src={restaurantImage(restaurant)}
                />
                <div className="restaurant-detail__overview">
                  <p className="restaurant-detail__eyebrow">
                    {restaurant.deliveryZone ?? 'Douala'} · {restaurant.cuisine ?? 'Cuisine'}
                  </p>
                  <h1>{restaurant.name}</h1>
                  {restaurant.description && (
                    <p className="restaurant-detail__tags">{restaurant.description}</p>
                  )}
                  <div className="restaurant-detail__metrics">
                    <span aria-label={`Note : ${formatRating(restaurant.avgRating)} sur 5`}>
                      <Icon name="star" size={17} />
                      {formatRating(restaurant.avgRating)}
                      {restaurant.ratingCount ? ` (${restaurant.ratingCount} avis)` : ''}
                    </span>
                    <span>
                      <Icon name="clock" size={17} />
                      {restaurant.estimatedMins
                        ? `${restaurant.estimatedMins} min`
                        : 'Délai à confirmer'}
                    </span>
                    <span>
                      <Icon name="truck" size={17} />
                      Livraison {formatXaf(restaurant.deliveryFee)}
                    </span>
                  </div>
                  {!restaurant.isOpen && (
                    <p className="restaurant-detail__sample-note">
                      Ce restaurant est fermé pour le moment : vous pouvez consulter la carte.
                    </p>
                  )}
                </div>
              </header>

              <section aria-label="Informations pratiques" className="restaurant-detail__info">
                <article>
                  <span className="restaurant-detail__info-icon">
                    <Icon name="clock" size={20} />
                  </span>
                  <div>
                    <h2>Horaires</h2>
                    <p>
                      {formatOpeningHours(restaurant.openingHours) || 'Horaires non renseignés'}
                    </p>
                  </div>
                </article>
                <article>
                  <span className="restaurant-detail__info-icon">
                    <Icon name="pin" size={20} />
                  </span>
                  <div>
                    <h2>Zone de livraison</h2>
                    <p>{restaurant.deliveryZone || 'Non renseignée'}</p>
                  </div>
                </article>
              </section>

              <section aria-labelledby="restaurant-menu-title" className="restaurant-menu">
                <div className="restaurant-menu__heading">
                  <div>
                    <p className="restaurant-detail__eyebrow">À découvrir</p>
                    <h2 id="restaurant-menu-title">La carte</h2>
                  </div>
                  {visibleCategories.length > 1 && (
                    <nav aria-label="Catégories du menu" className="restaurant-menu__nav">
                      {visibleCategories.map((category) => (
                        <a href={`#menu-${category.id}`} key={category.id}>
                          {category.name}
                        </a>
                      ))}
                    </nav>
                  )}
                </div>

                {searching && visibleCategories.length === 0 && (
                  <EmptyState
                    description="Essayez un autre nom de plat."
                    illustration="search"
                    title={`Aucun plat ne correspond à « ${query.trim()} ».`}
                  />
                )}
                {categories.length > 0 ? (
                  visibleCategories.map((category) => (
                    <section
                      aria-labelledby={`menu-title-${category.id}`}
                      className="restaurant-menu__category"
                      id={`menu-${category.id}`}
                      key={category.id}
                    >
                      <h3 id={`menu-title-${category.id}`}>{category.name}</h3>
                      <div className="restaurant-menu__dishes">
                        {category.dishes.map((dish, index) => (
                          <article
                            className={`menu-dish${dish.available ? '' : ' menu-dish--unavailable'} ${staggerProps(index).className}`}
                            key={dish.id}
                            style={staggerProps(index).style}
                          >
                            <DishImage className="menu-dish__photo" src={dish.photo} />
                            <div className="menu-dish__copy">
                              <h4>{dish.name}</h4>
                              {dish.description && <p>{dish.description}</p>}
                              <strong>{formatXaf(dish.price)}</strong>
                              {!dish.available && <small>Indisponible pour le moment</small>}
                            </div>
                            <DishCustomization
                              dish={dish}
                              onAdd={handleAddItem}
                              restaurantOpen={restaurant.isOpen}
                            />
                          </article>
                        ))}
                      </div>
                    </section>
                  ))
                ) : (
                  <EmptyState
                    description="Revenez bientôt : le restaurant prépare sa carte."
                    illustration="menu"
                    title="Le menu de ce restaurant n’est pas encore disponible."
                  />
                )}
              </section>

              <section aria-labelledby="restaurant-reviews-title" className="restaurant-menu">
                <h2 id="restaurant-reviews-title">Avis des clients</h2>
                {reviews.length === 0 ? (
                  <p className="restaurant-feedback">Aucun avis pour le moment.</p>
                ) : (
                  <ul className="restaurant-reviews">
                    {reviews.map((review) => (
                      <li key={review.id}>
                        <strong>
                          {'★'.repeat(review.rating)}
                          {'☆'.repeat(5 - review.rating)}
                        </strong>{' '}
                        <span>{review.author ?? review.client?.name ?? 'Client'}</span> ·{' '}
                        <small>{formatDateTime(review.createdAt)}</small>
                        {review.comment && <p>{review.comment}</p>}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          )}

          {!loading && !restaurant && !error && (
            <Card as="section" className="restaurant-not-found" panel>
              <EmptyState
                action={<Button href="/restaurants">Retour au catalogue</Button>}
                description="Cette adresse ne correspond à aucun restaurant du catalogue."
                illustration="search"
                title="Restaurant introuvable"
              />
            </Card>
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}
