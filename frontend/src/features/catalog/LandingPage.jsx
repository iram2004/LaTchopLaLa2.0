import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '../../shared/components/Button.jsx';
import { Icon } from '../../shared/components/Icon.jsx';
import { InstallAppButton } from '../../shared/components/InstallAppButton.jsx';
import { RestaurantCard } from '../../shared/components/RestaurantCard.jsx';
import { SectionHeading } from '../../shared/components/SectionHeading.jsx';
import { useCart } from '../cart/CartContext.jsx';
import { useAuth, roleDestinations } from '../../app/providers.jsx';
import { toRestaurantCard, useRestaurants } from '../../shared/utils/restaurants.js';
import { matchesRestaurant, normalizeText } from '../../shared/utils/search.js';

const cities = ['Douala', 'Yaoundé'];

const categories = [
  {
    name: 'Plats camerounais',
    description: 'Les recettes qui nous rassemblent.',
    icon: 'bowl',
  },
  {
    name: 'Grillades',
    description: 'Braisés, fumés et grillés.',
    icon: 'flame',
  },
  {
    name: 'Fast-food',
    description: 'Une pause gourmande et rapide.',
    icon: 'burger',
  },
  {
    name: 'Poissons',
    description: 'La fraîcheur au menu.',
    icon: 'fish',
  },
  {
    name: 'Desserts',
    description: 'Une douceur pour finir.',
    icon: 'cake',
  },
  {
    name: 'Boissons locales',
    description: 'Des saveurs à boire bien fraîches.',
    icon: 'drink',
  },
];

const deliveryZones = [
  {
    city: 'Douala',
    intro: 'Du bord du Wouri aux quartiers résidentiels.',
    neighborhoods: ['Akwa', 'Bonapriso', 'Bonamoussadi', 'Makepe', 'Deido', 'Logbessou'],
  },
  {
    city: 'Yaoundé',
    intro: 'Des bonnes adresses du centre aux quartiers voisins.',
    neighborhoods: ['Centre-ville', 'Bastos', 'Mvan', 'Odza', 'Essos', 'Biyem-Assi'],
  },
];

const steps = [
  {
    number: '01',
    icon: 'search',
    title: 'Trouvez votre envie',
    description:
      'Choisissez votre ville, explorez les cuisines et repérez les restaurants ouverts.',
  },
  {
    number: '02',
    icon: 'cart',
    title: 'Composez votre panier',
    description: 'Sélectionnez vos plats, précisez votre adresse et choisissez votre paiement.',
  },
  {
    number: '03',
    icon: 'truck',
    title: 'Suivez votre commande',
    description: 'Le restaurant prépare votre repas. Suivez chaque étape jusqu’à la livraison.',
  },
];

function Brand({ footer = false, href = '#accueil' }) {
  return (
    <a
      aria-label="LaTchopLaLa, accueil"
      className={`brand${footer ? ' brand--footer' : ''}`}
      href={href}
    >
      <img alt="LaTchop LÀ LÀ" height="51" src="/latchoplala-logo.jpeg" width="162" />
    </a>
  );
}

// Barre de recherche de la navbar : un seul champ blanc arrondi, loupe grise, sans bouton.
// Entree lance la recherche ; le filtrage en direct est gere par la page (state + .filter()).
function NavbarSearch({ query, onQueryChange, onSubmit }) {
  return (
    <form
      className="navbar-search group flex h-11 w-[clamp(210px,24vw,310px)] items-center gap-2.5 rounded-full border border-gray-200 bg-white px-4 shadow-sm transition-shadow duration-200 focus-within:border-gray-300 focus-within:shadow-[0_6px_20px_rgba(17,24,39,0.12)]"
      onSubmit={onSubmit}
      role="search"
    >
      <Icon className="shrink-0 text-gray-400" name="search" size={18} />
      <label className="sr-only" htmlFor="navbar-search">
        Rechercher un plat ou un restaurant
      </label>
      <input
        autoComplete="off"
        className="h-full w-full min-w-0 border-0 bg-transparent p-0 text-sm text-gray-800 outline-none placeholder:text-gray-400 focus:ring-0"
        id="navbar-search"
        onChange={(event) => onQueryChange(event.target.value)}
        placeholder="Rechercher un plat, un restaurant..."
        type="search"
        value={query}
      />
      <button className="sr-only" type="submit">
        Rechercher
      </button>
    </form>
  );
}

function SearchForm({ city, onCityChange, query, onQueryChange, onSubmit, compact = false }) {
  return (
    <form
      className={`search-form${compact ? ' search-form--compact' : ''}`}
      onSubmit={onSubmit}
      role="search"
    >
      {!compact && (
        <label className="search-form__city">
          <Icon name="pin" size={19} />
          <span className="sr-only">Ville de livraison</span>
          <select
            aria-label="Ville de livraison"
            onChange={(event) => onCityChange(event.target.value)}
            value={city}
          >
            {cities.map((cityName) => (
              <option key={cityName} value={cityName}>
                {cityName}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="search-form__query">
        <Icon name="search" size={19} />
        <span className="sr-only">Restaurant, plat ou quartier</span>
        <input
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder={compact ? 'Plat ou restaurant' : 'Un plat, un restaurant, un quartier…'}
          type="search"
          value={query}
        />
      </label>
      <button className="search-form__submit" type="submit">
        <Icon name="search" size={18} />
        <span>{compact ? 'Chercher' : 'Explorer'}</span>
      </button>
    </form>
  );
}

function Header({
  authPage = false,
  cartCount = 0,
  cartOpen,
  menuOpen,
  onAuthClick,
  onCartClick,
  onMenuClick,
  onQueryChange,
  onSearch,
  query,
}) {
  const { user, logout } = useAuth();
  async function handleLogout() {
    await logout();
    window.location.assign('/');
  }
  const homePrefix = authPage ? '/' : '';
  const navLinks = [
    { href: `${homePrefix}#categories`, label: 'Explorer' },
    { href: authPage ? '/restaurants' : '#restaurants', label: 'Restaurants' },
    { href: `${homePrefix}#zones`, label: 'Nos villes' },
    { href: `${homePrefix}#contact`, label: 'Contact' },
  ];

  return (
    <header className="site-header">
      <div className="site-header__inner">
        <Brand href={authPage ? '/#accueil' : '#accueil'} />
        <nav aria-label="Navigation principale" className="desktop-nav">
          {navLinks.map((link) => (
            <a href={link.href} key={link.href}>
              {link.label}
            </a>
          ))}
        </nav>
        <div className="site-header__actions">
          <NavbarSearch onQueryChange={onQueryChange} onSubmit={onSearch} query={query} />
          {user ? (
            <>
              <Button
                className="header-auth header-auth--signup"
                href={user.role === 'CLIENT' ? '/commandes' : roleDestinations[user.role]}
              >
                {user.role === 'CLIENT' ? 'Mes commandes' : 'Mon espace'}
              </Button>
              <Button
                className="header-auth header-auth--login"
                onClick={handleLogout}
                variant="outline"
              >
                Déconnexion
              </Button>
            </>
          ) : (
            <>
              <Button
                className="header-auth header-auth--signup"
                onClick={() => onAuthClick('signup')}
              >
                S’inscrire
              </Button>
              <Button
                className="header-auth header-auth--login"
                onClick={() => onAuthClick('login')}
                variant="outline"
              >
                Connexion
              </Button>
            </>
          )}
          <div className="cart-wrap">
            <button
              aria-expanded={cartOpen}
              aria-label={
                cartOpen
                  ? 'Fermer le panier'
                  : `Ouvrir le panier, ${cartCount} article${cartCount > 1 ? 's' : ''}`
              }
              className="icon-button cart-button"
              onClick={onCartClick}
              type="button"
            >
              <Icon name="cart" size={22} />
              <span className="cart-button__count">{cartCount}</span>
            </button>
            {cartOpen && (
              <div className="cart-popover" role="status">
                <strong>{cartCount > 0 ? 'Votre panier est prêt' : 'Votre panier est vide'}</strong>
                <p>
                  {cartCount > 0
                    ? `${cartCount} article${cartCount > 1 ? 's' : ''} dans votre panier.`
                    : 'Choisissez un restaurant pour commencer.'}
                </p>
                <a
                  href={cartCount > 0 ? '/cart' : authPage ? '/restaurants' : '#restaurants'}
                  onClick={onCartClick}
                >
                  {cartCount > 0 ? 'Voir mon panier' : 'Voir les restaurants'}
                  <Icon name="arrowRight" size={16} />
                </a>
              </div>
            )}
          </div>
          <button
            aria-expanded={menuOpen}
            aria-label={menuOpen ? 'Fermer le menu' : 'Ouvrir le menu'}
            className="icon-button mobile-menu-button"
            onClick={onMenuClick}
            type="button"
          >
            <Icon name={menuOpen ? 'close' : 'menu'} size={23} />
          </button>
        </div>
      </div>
      {menuOpen && (
        <nav aria-label="Navigation mobile" className="mobile-nav">
          {navLinks.map((link) => (
            <a href={link.href} key={link.href} onClick={onMenuClick}>
              {link.label}
            </a>
          ))}
          {user ? (
            <>
              <a href={user.role === 'CLIENT' ? '/commandes' : roleDestinations[user.role]}>
                {user.role === 'CLIENT' ? 'Mes commandes' : 'Mon espace'}
              </a>
              <button onClick={handleLogout} type="button">
                Déconnexion
              </button>
            </>
          ) : (
            <>
              <button onClick={() => onAuthClick('signup')} type="button">
                S’inscrire
              </button>
              <button onClick={() => onAuthClick('login')} type="button">
                Connexion
              </button>
            </>
          )}
        </nav>
      )}
    </header>
  );
}

// query / onQueryChange (facultatifs) : la page hote filtre ses resultats en direct.
// Sans onSearchSubmit, Entree ouvre le catalogue filtre (/restaurants?q=...).
export function AuthHeader({
  onAuthClick,
  onSearchSubmit,
  selectedCity,
  onCitySelect,
  query: controlledQuery,
  onQueryChange,
}) {
  const navigate = useNavigate();
  const { itemCount } = useCart();
  const [localCity, setLocalCity] = useState(cities[0]);
  const city = selectedCity ?? localCity;
  const [localQuery, setLocalQuery] = useState('');
  const query = controlledQuery ?? localQuery;
  const setQuery = onQueryChange ?? setLocalQuery;
  const [menuOpen, setMenuOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);

  function handleCityChange(nextCity) {
    if (onCitySelect) {
      onCitySelect(nextCity);
      return;
    }
    setLocalCity(nextCity);
  }

  function handleSearch(event) {
    event.preventDefault();
    if (onSearchSubmit) {
      onSearchSubmit({ city, query });
      return;
    }
    const q = query.trim();
    navigate(q ? `/restaurants?q=${encodeURIComponent(q)}` : '/restaurants');
  }

  return (
    <Header
      authPage
      cartOpen={cartOpen}
      cartCount={itemCount}
      city={city}
      menuOpen={menuOpen}
      onAuthClick={onAuthClick}
      onCartClick={() => setCartOpen((isOpen) => !isOpen)}
      onCityChange={handleCityChange}
      onMenuClick={() => setMenuOpen((isOpen) => !isOpen)}
      onQueryChange={setQuery}
      onSearch={handleSearch}
      query={query}
    />
  );
}

function Hero({ city, onCityChange, onQueryChange, onSearch, query }) {
  return (
    <section aria-labelledby="hero-title" className="hero" id="accueil">
      <img
        alt=""
        aria-hidden="true"
        className="hero__image"
        decoding="async"
        fetchPriority="high"
        src="https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=1600&q=75"
      />
      <div className="hero__inner page-container">
        <div className="hero__copy">
          <p className="eyebrow eyebrow--light">
            <span className="eyebrow__dot" />
            La livraison qui a du goût
          </p>
          <h1 id="hero-title">
            Le bon goût,
            <br />
            <span>sans attendre.</span>
          </h1>
          <p className="hero__description">
            Les belles saveurs de Douala et Yaoundé, à portée de commande. Choisissez votre adresse
            et laissez-vous tenter.
          </p>
          <SearchForm
            city={city}
            onCityChange={onCityChange}
            onQueryChange={onQueryChange}
            onSubmit={onSearch}
            query={query}
          />
          <div aria-label="Avantages LaTchopLaLa" className="hero__promises">
            <span>
              <Icon name="bolt" size={17} />
              Une commande simple
            </span>
            <span>
              <Icon name="shield" size={17} />
              Paiement Mobile Money ou espèces
            </span>
          </div>
          <InstallAppButton className="hero__install" />
        </div>
        <div aria-hidden="true" className="hero__stamp">
          <span>Bon</span>
          <Icon name="clock" size={25} />
          <span>& vite</span>
        </div>
      </div>
      <a className="hero__scroll" href="#categories">
        Découvrir <Icon name="arrowRight" size={16} />
      </a>
    </section>
  );
}

function CuisineGrid({ onSelect }) {
  return (
    <div className="cuisine-grid">
      {categories.map((category) => (
        <button
          className="cuisine-card"
          key={category.name}
          onClick={() => onSelect(category.name)}
          type="button"
        >
          <span className="cuisine-card__icon">
            <Icon name={category.icon} size={26} />
          </span>
          <span className="cuisine-card__name">{category.name}</span>
          <span className="cuisine-card__description">{category.description}</span>
        </button>
      ))}
    </div>
  );
}

function DeliveryZones({ onCitySelect }) {
  return (
    <div className="zone-grid">
      {deliveryZones.map((zone, index) => (
        <article className={`zone-card zone-card--${index + 1}`} key={zone.city}>
          <div className="zone-card__topline">
            <span className="zone-card__icon">
              <Icon name="pin" size={23} />
            </span>
            <span className="zone-card__label">Ville desservie</span>
          </div>
          <h3>{zone.city}</h3>
          <p>{zone.intro}</p>
          <div aria-label={`Quartiers de ${zone.city}`} className="zone-card__neighborhoods">
            {zone.neighborhoods.map((neighborhood) => (
              <span key={neighborhood}>{neighborhood}</span>
            ))}
          </div>
          <button className="text-link" onClick={() => onCitySelect(zone.city)} type="button">
            Explorer {zone.city} <Icon name="arrowRight" size={17} />
          </button>
        </article>
      ))}
    </div>
  );
}

function HowItWorks() {
  return (
    <div className="steps-grid">
      {steps.map((step, index) => (
        <article className="step-card" key={step.number}>
          <div className="step-card__topline">
            <span className="step-card__number">{step.number}</span>
            <span className="step-card__icon">
              <Icon name={step.icon} size={25} />
            </span>
            {index < steps.length - 1 && <span aria-hidden="true" className="step-card__line" />}
          </div>
          <h3>{step.title}</h3>
          <p>{step.description}</p>
        </article>
      ))}
    </div>
  );
}

function AppPromo() {
  return (
    <section aria-labelledby="app-title" className="app-promo" id="application">
      <div className="app-promo__inner page-container">
        <div className="app-promo__copy">
          <p className="eyebrow eyebrow--light">LaTchop dans votre poche</p>
          <h2 id="app-title">
            Vos envies voyagent
            <br />
            <span>avec vous.</span>
          </h2>
          <p>
            Une expérience pensée pour le mobile, du choix du plat au suivi de la livraison. Les
            applications natives arrivent bientôt.
          </p>
          <div className="app-promo__stores">
            <InstallAppButton />
            <button aria-disabled="true" className="store-button" disabled type="button">
              <span className="store-button__label">Télécharger sur</span>
              <strong>App Store · Bientôt</strong>
            </button>
            <button aria-disabled="true" className="store-button" disabled type="button">
              <span className="store-button__label">Disponible sur</span>
              <strong>Google Play · Bientôt</strong>
            </button>
          </div>
        </div>
        <div aria-hidden="true" className="phone-mockup">
          <div className="phone-mockup__speaker" />
          <div className="phone-mockup__screen">
            <div className="phone-mockup__top">
              <span>LaTchopLaLa</span>
              <Icon name="pin" size={16} />
            </div>
            <p className="phone-mockup__greeting">Bonjour, on mange quoi ?</p>
            <div className="phone-mockup__search">
              <Icon name="search" size={15} />
              <span>Un plat, une envie…</span>
            </div>
            <img
              alt=""
              aria-hidden="true"
              className="phone-mockup__image"
              decoding="async"
              loading="lazy"
              src="https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=640&q=75"
            />
            <div className="phone-mockup__restaurant">
              <span>
                <strong>Les Saveurs du Wouri</strong>
                <small>Plats camerounais · 25–35 min</small>
              </span>
              <span className="phone-mockup__rating">
                <Icon name="star" size={12} /> 4,8
              </span>
            </div>
            <div className="phone-mockup__tabs">
              <Icon name="search" size={16} />
              <Icon name="cart" size={16} />
              <Icon name="phone" size={16} />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export function Footer() {
  return (
    <footer className="site-footer" id="contact">
      <div className="site-footer__main page-container">
        <div className="site-footer__brand">
          <Brand footer href="/#accueil" />
          <p>
            Les saveurs d’ici, livrées avec le sourire. LaTchopLaLa rapproche clients, restaurants
            et livreurs au Cameroun.
          </p>
          <div className="site-footer__social">
            <span className="site-footer__social-note">Nos réseaux arrivent bientôt</span>
            <span className="site-footer__social-channel">
              <Icon name="instagram" size={18} />
              Instagram · bientôt
            </span>
            <span className="site-footer__social-channel">
              <Icon name="facebook" size={17} />
              Facebook · bientôt
            </span>
          </div>
        </div>
        <div className="site-footer__column">
          <h2>À découvrir</h2>
          <a href="/#categories">Plats camerounais</a>
          <a href="/#categories">Grillades</a>
          <a href="/#categories">Fast-food</a>
          <a href="/#restaurants">Restaurants populaires</a>
          <a href="/#comment-ca-marche">Comment ça marche</a>
          <a href="/#application">Application mobile</a>
        </div>
        <div className="site-footer__column">
          <h2>Quartiers populaires</h2>
          <a href="/#zones">Akwa · Bonapriso</a>
          <a href="/#zones">Bonamoussadi · Makepe</a>
          <a href="/#zones">Bastos · Mvan</a>
          <a href="/#zones">Odza · Biyem-Assi</a>
          <p>La disponibilité dépend de votre adresse.</p>
        </div>
        <div className="site-footer__column site-footer__column--contact">
          <h2>Besoin d’aide ?</h2>
          <p>Nos coordonnées seront publiées ici avant le lancement.</p>
          <p>Douala · Yaoundé, Cameroun</p>
        </div>
      </div>
      <div className="site-footer__bottom page-container" id="mentions-legales">
        <span>© 2026 LaTchopLaLa. Tous droits réservés.</span>
        <span>Mentions légales et confidentialité à publier avant le lancement.</span>
        <span>Fait avec goût au Cameroun</span>
      </div>
    </footer>
  );
}

export function LandingPage() {
  const navigate = useNavigate();
  const { itemCount } = useCart();
  const [city, setCity] = useState(cities[0]);
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);

  const { items: apiRestaurants, loading: restaurantsLoading } = useRestaurants({
    size: 12,
    open: 'all',
  });
  const visibleRestaurants = useMemo(() => {
    const normalizedQuery = normalizeText(query);
    const normalizedCategory = normalizeText(selectedCategory).split(' ').pop();
    return apiRestaurants.map(toRestaurantCard).filter((restaurant) => {
      const searchableContent = normalizeText(
        [restaurant.name, restaurant.city, restaurant.category, ...restaurant.tags].join(' '),
      );
      // Recherche : nom du restaurant OU nom d'un de ses plats (ou ville / cuisine).
      return (
        (!normalizedCategory || searchableContent.includes(normalizedCategory.slice(0, 6))) &&
        (!normalizedQuery ||
          searchableContent.includes(normalizedQuery) ||
          matchesRestaurant(restaurant, query))
      );
    });
  }, [apiRestaurants, query, selectedCategory]);

  function handleSearch(event) {
    event.preventDefault();
    setMenuOpen(false);
    document.getElementById('restaurants')?.scrollIntoView({ behavior: 'smooth' });
  }

  function selectCategory(category) {
    setSelectedCategory(category);
    setQuery('');
    document.getElementById('restaurants')?.scrollIntoView({ behavior: 'smooth' });
  }

  function selectCity(nextCity) {
    setCity(nextCity);
    setSelectedCategory('');
    setQuery('');
    document.getElementById('accueil')?.scrollIntoView({ behavior: 'smooth' });
  }

  function navigateToAuth(destination) {
    navigate(destination === 'signup' ? '/inscription' : '/connexion');
  }

  function toggleMenu() {
    setMenuOpen((isOpen) => !isOpen);
    setCartOpen(false);
  }

  return (
    <>
      <Header
        cartCount={itemCount}
        cartOpen={cartOpen}
        city={city}
        menuOpen={menuOpen}
        onAuthClick={navigateToAuth}
        onCartClick={() => setCartOpen((isOpen) => !isOpen)}
        onCityChange={setCity}
        onMenuClick={toggleMenu}
        onQueryChange={setQuery}
        onSearch={handleSearch}
        query={query}
      />
      <main>
        <Hero
          city={city}
          onCityChange={setCity}
          onQueryChange={setQuery}
          onSearch={handleSearch}
          query={query}
        />

        <section
          aria-labelledby="cuisines-title"
          className="section page-container"
          id="categories"
        >
          <SectionHeading
            id="cuisines-title"
            description="Des recettes locales aux envies du moment, trouvez votre prochaine bouchée."
            eyebrow="À la carte"
            title="Une cuisine pour chaque envie"
          />
          <CuisineGrid onSelect={selectCategory} />
        </section>

        <section
          aria-labelledby="restaurants-title"
          className="section section--muted"
          id="restaurants"
        >
          <div className="page-container">
            <SectionHeading
              id="restaurants-title"
              action={
                <span className="city-filter">
                  <Icon name="pin" size={17} />
                  <label className="sr-only" htmlFor="restaurant-city">
                    Ville des restaurants affichés
                  </label>
                  <select
                    id="restaurant-city"
                    onChange={(event) => setCity(event.target.value)}
                    value={city}
                  >
                    {cities.map((cityName) => (
                      <option key={cityName} value={cityName}>
                        {cityName}
                      </option>
                    ))}
                  </select>
                </span>
              }
              description="Une sélection d’exemples pour vous donner l’eau à la bouche."
              eyebrow="À savourer près de vous"
              title="Les restaurants à découvrir"
            />
            <div className="restaurant-toolbar">
              <p>
                {selectedCategory ? `Cuisine : ${selectedCategory}` : `Une sélection pour ${city}`}
              </p>
              {(selectedCategory || query) && (
                <button
                  className="text-link"
                  onClick={() => {
                    setSelectedCategory('');
                    setQuery('');
                  }}
                  type="button"
                >
                  Effacer les filtres <Icon name="close" size={16} />
                </button>
              )}
            </div>
            {restaurantsLoading ? (
              <p className="catalog-result-count" role="status">
                Chargement des restaurants…
              </p>
            ) : visibleRestaurants.length > 0 ? (
              <div className="restaurant-grid">
                {visibleRestaurants.map((restaurant) => (
                  <Link
                    aria-label={`Voir le menu de ${restaurant.name}`}
                    className="restaurant-card-link"
                    key={restaurant.id}
                    to={`/restaurants/${restaurant.id}`}
                  >
                    <RestaurantCard restaurant={restaurant} />
                  </Link>
                ))}
              </div>
            ) : (
              <div className="empty-results" role="status">
                <span className="empty-results__icon">
                  <Icon name="search" size={25} />
                </span>
                <h3>Aucun restaurant trouvé pour cette recherche</h3>
                <p>Essayez un autre plat ou choisissez une autre cuisine.</p>
                <Button
                  onClick={() => {
                    setQuery('');
                    setSelectedCategory('');
                  }}
                  variant="outline"
                >
                  Voir tous les restaurants
                </Button>
              </div>
            )}
            <p className="section-footnote">
              Restaurants, notes, prix, frais et délais présentés à titre illustratif. Les frais et
              la disponibilité varient selon le quartier.
            </p>
          </div>
        </section>

        <section aria-labelledby="zones-title" className="section page-container" id="zones">
          <SectionHeading
            align="center"
            id="zones-title"
            description="Douala et Yaoundé, avec une sélection de quartiers à explorer."
            eyebrow="LaTchop près de chez vous"
            title="On livre dans votre quartier"
          />
          <DeliveryZones onCitySelect={selectCity} />
          <p className="section-footnote section-footnote--center">
            Vérifiez la disponibilité et les frais de livraison en indiquant votre adresse.
          </p>
        </section>

        <section
          aria-labelledby="steps-title"
          className="section how-it-works"
          id="comment-ca-marche"
        >
          <div className="page-container">
            <SectionHeading
              align="center"
              id="steps-title"
              description="De la découverte à la dégustation, tout simplement."
              eyebrow="Votre repas en quelques gestes"
              title="Comment ça marche ?"
            />
            <HowItWorks />
          </div>
        </section>

        <AppPromo />
      </main>
      <Footer />
      <a aria-label="Retour en haut de page" className="back-to-top" href="#accueil">
        <Icon name="arrowRight" size={19} />
      </a>
    </>
  );
}
