import { Icon } from './Icon.jsx';
import { RestaurantImage } from './RestaurantImage.jsx';

export function RestaurantCard({ restaurant }) {
  return (
    <article className="restaurant-card">
      <div className="restaurant-card__image-wrap">
        <RestaurantImage
          alt={restaurant.imageAlt}
          className="restaurant-card__image"
          decoding="async"
          loading="lazy"
          src={restaurant.image}
        />
        {restaurant.promotion && (
          <span className="restaurant-card__promotion">{restaurant.promotion}</span>
        )}
        <span className="restaurant-card__open">
          <span aria-hidden="true" />
          {restaurant.isOpen === false ? 'Fermé' : 'Ouvert'}
        </span>
      </div>
      <div className="restaurant-card__content">
        <div className="restaurant-card__title-row">
          <div>
            <p className="restaurant-card__city">{restaurant.city}</p>
            <h3>{restaurant.name}</h3>
          </div>
          <span
            className="restaurant-card__rating"
            aria-label={`Note : ${restaurant.rating} sur 5`}
          >
            <Icon name="star" size={15} />
            {restaurant.rating}
          </span>
        </div>
        <p className="restaurant-card__stats">
          {restaurant.ratingCount ?? 0} avis · {restaurant.orderCount ?? 0} commande
          {(restaurant.orderCount ?? 0) > 1 ? 's' : ''}
        </p>
        <div className="restaurant-card__tags">
          {restaurant.tags.map((tag) => (
            <span key={tag}>{tag}</span>
          ))}
        </div>
        <div className="restaurant-card__details">
          <span>
            <Icon name="clock" size={16} />
            {restaurant.eta}
          </span>
          <span>
            <Icon name="truck" size={16} />
            {restaurant.deliveryFee}
          </span>
          <span className="restaurant-card__price">{restaurant.priceFrom}</span>
        </div>
      </div>
    </article>
  );
}
