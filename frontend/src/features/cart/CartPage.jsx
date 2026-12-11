import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AuthHeader, Footer } from '../catalog/LandingPage.jsx';
import { useCart } from './CartContext.jsx';
import { useAuth } from '../../app/providers.jsx';
import { api, formatXaf } from '../../shared/api/client.js';
import { Button } from '../../shared/components/Button.jsx';
import { AnimatedNumber } from '../../shared/components/AnimatedNumber.jsx';
import { Card } from '../../shared/components/Card.jsx';
import { EmptyState } from '../../shared/components/EmptyState.jsx';
import { SkeletonList } from '../../shared/components/Skeleton.jsx';
import { staggerProps } from '../../shared/components/stagger.js';
import { useToast } from '../../shared/components/Toast.jsx';
import '../client/client.css';

const emptyAddress = { street: '', district: '', city: 'Douala' };

// Panier (F-20, F-21) et validation de commande (F-22, F-23, F-24) : le total affiche
// est indicatif, le serveur recalcule tous les prix a la creation.
export function CartPage() {
  const navigate = useNavigate();
  const { user, ready } = useAuth();
  const { cart, itemCount, loading, error, refresh, updateQuantity, removeItem } = useCart();
  const toast = useToast();
  // Retours d'action en toasts (succes vert, erreur rouge) ; l'erreur de chargement reste en ligne.
  const setFeedback = (next) => {
    if (!next) return;
    if (next.type === 'error') toast.error(next.message);
    else toast.success(next.message);
  };
  const [mode, setMode] = useState('DELIVERY');
  const [addresses, setAddresses] = useState([]);
  const [addressId, setAddressId] = useState('new');
  const [address, setAddress] = useState(emptyAddress);
  const [saveAddress, setSaveAddress] = useState(true);
  const [note, setNote] = useState('');
  const [promoInput, setPromoInput] = useState('');
  const [promo, setPromo] = useState(null);
  const [paymentMethod, setPaymentMethod] = useState('ONLINE');
  const [cashAllowed, setCashAllowed] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const isClient = user?.role === 'CLIENT';

  useEffect(() => {
    api('/settings')
      .then((settings) => setCashAllowed(Boolean(settings.cashOnDelivery)))
      .catch(() => setCashAllowed(false));
  }, []);

  useEffect(() => {
    if (!isClient) return;
    api('/users/me/addresses')
      .then((list) => {
        const items = Array.isArray(list) ? list : (list.items ?? []);
        setAddresses(items);
        if (items.length) setAddressId(items.find((a) => a.isDefault)?.id ?? items[0].id);
      })
      .catch(() => setAddresses([]));
  }, [isClient]);

  function handleAuthClick(intent) {
    navigate(intent === 'signup' ? '/inscription' : '/connexion');
  }

  async function run(action, successMessage) {
    try {
      await action();
      setFeedback(successMessage ? { type: 'success', message: successMessage } : null);
    } catch (err) {
      setFeedback({ type: 'error', message: err.message });
    }
  }

  async function applyPromo() {
    if (!promoInput.trim()) return;
    try {
      const result = await api('/promo-codes/validate', {
        method: 'POST',
        body: { code: promoInput.trim() },
      });
      setPromo(result);
      setFeedback({ type: 'success', message: `Code ${result.code} appliqué.` });
    } catch (err) {
      setPromo(null);
      setFeedback({ type: 'error', message: err.message });
    }
  }

  async function submitOrder(event) {
    event.preventDefault();
    setFeedback(null);
    if (mode === 'DELIVERY' && addressId === 'new' && address.street.trim().length < 2) {
      setFeedback({ type: 'error', message: 'Saisissez l’adresse de livraison.' });
      return;
    }
    setSubmitting(true);
    try {
      const body = {
        mode,
        paymentMethod,
        ...(note.trim() && { note: note.trim() }),
        ...(promo && { promoCode: promo.code }),
      };
      if (mode === 'DELIVERY') {
        if (addressId !== 'new') body.addressId = addressId;
        else {
          body.address = {
            street: address.street.trim(),
            city: address.city.trim() || 'Douala',
            ...(address.district.trim() && { district: address.district.trim() }),
          };
          body.saveAddress = saveAddress;
        }
      }
      const order = await api('/orders', { method: 'POST', body });
      await refresh();
      if (paymentMethod === 'ONLINE') {
        // Paiement Orange Money / MTN MoMo : choix de l'operateur et du numero sur la page dediee.
        navigate(`/paiement/${order.id}`);
      } else {
        navigate(`/commandes/${order.id}`);
      }
    } catch (err) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  const deliveryFee = mode === 'DELIVERY' ? cart.deliveryFee : 0;
  const discount = promo?.discount ?? 0;
  const total = Math.max(0, cart.subtotal - discount) + deliveryFee;
  const hasUnavailable = cart.items.some((item) => !item.available);

  return (
    <>
      <AuthHeader onAuthClick={handleAuthClick} />
      <main className="cart-page lt-app lt-page">
        <div className="page-container cart-page__container">
          <nav aria-label="Fil d’Ariane" className="restaurant-breadcrumb">
            <Link to="/restaurants">Restaurants</Link>
            <span aria-hidden="true">/</span>
            <span>Mon panier</span>
          </nav>

          <div className="cart-page__heading">
            <div>
              <p className="catalog-intro__eyebrow">Votre sélection</p>
              <h1>Mon panier</h1>
              <p>
                {itemCount > 0
                  ? `Votre panier chez ${cart.restaurant?.name}.`
                  : 'Les plats choisis apparaîtront ici.'}
              </p>
            </div>
            {itemCount > 0 && (
              <Button href={`/restaurants/${cart.restaurant?.id}`} variant="outline">
                Ajouter d’autres plats
              </Button>
            )}
          </div>

          {error && (
            <p className="cart-feedback cart-feedback--error" role="alert">
              {error}
            </p>
          )}

          {ready && !user && (
            <Card panel>
              <EmptyState
                action={<Button href="/connexion">Se connecter</Button>}
                description="Votre panier est conservé dans votre compte, même après déconnexion."
                illustration="cart"
                title="Connectez-vous pour retrouver votre panier"
              />
            </Card>
          )}

          {user && !isClient && (
            <Card panel>
              <EmptyState
                description="Connectez-vous avec un compte client pour commander."
                illustration="cart"
                title="Le panier est réservé aux clients"
              />
            </Card>
          )}

          {isClient && loading && cart.items.length === 0 && (
            <SkeletonList count={3} label="Chargement du panier…" />
          )}

          {isClient && !loading && cart.items.length === 0 && (
            <Card panel>
              <EmptyState
                action={<Button href="/restaurants">Explorer les restaurants</Button>}
                description="Parcourez les restaurants pour trouver un plat qui vous plaît."
                illustration="cart"
                title="Votre panier est vide"
              />
            </Card>
          )}

          {isClient && cart.items.length > 0 && (
            <form className="cart-layout" onSubmit={submitOrder}>
              <section aria-labelledby="cart-items-title" className="cart-items">
                <h2 id="cart-items-title">Articles ({itemCount})</h2>
                <div className="cart-items__list">
                  {cart.items.map((item, index) => (
                    <article
                      className={`cart-item ${staggerProps(index).className}`}
                      key={item.id}
                      style={staggerProps(index).style}
                    >
                      <div className="cart-item__details">
                        <h3>{item.name}</h3>
                        {item.options.length > 0 && (
                          <p className="cart-item__note">
                            {item.options.map((option) => option.name).join(', ')}
                          </p>
                        )}
                        {!item.available && (
                          <p className="cart-item__note cart-item__note--error">
                            {item.issues.join(' · ')} : retirez cet article pour commander.
                          </p>
                        )}
                        <p className="cart-item__unit-price">{formatXaf(item.unitPrice)} l’unité</p>
                      </div>
                      <div className="cart-item__actions">
                        <div aria-label={`Quantité de ${item.name}`} className="quantity-control">
                          <button
                            aria-label={`Diminuer la quantité de ${item.name}`}
                            disabled={item.quantity <= 1}
                            onClick={() => run(() => updateQuantity(item.id, item.quantity - 1))}
                            type="button"
                          >
                            −
                          </button>
                          <output
                            aria-live="polite"
                            className="motion-safe:animate-lt-bump"
                            key={item.quantity}
                          >
                            {item.quantity}
                          </output>
                          <button
                            aria-label={`Augmenter la quantité de ${item.name}`}
                            disabled={item.quantity >= 99}
                            onClick={() => run(() => updateQuantity(item.id, item.quantity + 1))}
                            type="button"
                          >
                            +
                          </button>
                        </div>
                        <strong className="cart-item__line-total">
                          {formatXaf(item.lineTotal)}
                        </strong>
                        <button
                          aria-label={`Retirer ${item.name} du panier`}
                          className="cart-item__remove"
                          onClick={() =>
                            run(() => removeItem(item.id), `${item.name} retiré du panier.`)
                          }
                          type="button"
                        >
                          Supprimer
                        </button>
                      </div>
                    </article>
                  ))}
                </div>

                <fieldset className="checkout-block">
                  <legend>Mode de réception</legend>
                  <label className="checkout-choice">
                    <input
                      checked={mode === 'DELIVERY'}
                      name="mode"
                      onChange={() => setMode('DELIVERY')}
                      type="radio"
                    />
                    Livraison ({formatXaf(cart.deliveryFee)})
                  </label>
                  <label className="checkout-choice">
                    <input
                      checked={mode === 'PICKUP'}
                      name="mode"
                      onChange={() => setMode('PICKUP')}
                      type="radio"
                    />
                    Retrait au restaurant (gratuit)
                  </label>
                </fieldset>

                {mode === 'DELIVERY' && (
                  <fieldset className="checkout-block">
                    <legend>Adresse de livraison</legend>
                    {addresses.length > 0 && (
                      <label className="checkout-field">
                        <span>Adresse enregistrée</span>
                        <select
                          onChange={(event) => setAddressId(event.target.value)}
                          value={addressId}
                        >
                          {addresses.map((a) => (
                            <option key={a.id} value={a.id}>
                              {[a.label, a.street, a.district, a.city].filter(Boolean).join(' · ')}
                            </option>
                          ))}
                          <option value="new">Nouvelle adresse…</option>
                        </select>
                      </label>
                    )}
                    {addressId === 'new' && (
                      <>
                        <label className="checkout-field">
                          <span>Rue et repère</span>
                          <input
                            maxLength={200}
                            onChange={(event) =>
                              setAddress({ ...address, street: event.target.value })
                            }
                            placeholder="Ex. rue Joss, près de la pharmacie"
                            required
                            value={address.street}
                          />
                        </label>
                        <label className="checkout-field">
                          <span>Quartier</span>
                          <input
                            maxLength={120}
                            onChange={(event) =>
                              setAddress({ ...address, district: event.target.value })
                            }
                            placeholder="Ex. Akwa"
                            value={address.district}
                          />
                        </label>
                        <label className="checkout-field">
                          <span>Ville</span>
                          <input
                            maxLength={120}
                            onChange={(event) =>
                              setAddress({ ...address, city: event.target.value })
                            }
                            value={address.city}
                          />
                        </label>
                        <label className="checkout-choice">
                          <input
                            checked={saveAddress}
                            onChange={(event) => setSaveAddress(event.target.checked)}
                            type="checkbox"
                          />
                          Enregistrer cette adresse
                        </label>
                      </>
                    )}
                  </fieldset>
                )}

                <div className="cart-restaurant-note">
                  <label htmlFor="restaurant-note">
                    <span>Note pour le restaurant ou le livreur (facultatif)</span>
                    <textarea
                      id="restaurant-note"
                      maxLength={500}
                      onChange={(event) => setNote(event.target.value)}
                      placeholder="Ex. merci de séparer les sauces"
                      value={note}
                    />
                    <small>500 caractères maximum.</small>
                  </label>
                </div>
              </section>

              <aside aria-labelledby="cart-summary-title" className="cart-summary">
                <h2 id="cart-summary-title">Récapitulatif</h2>
                <div className="cart-summary__row">
                  <span>Sous-total ({itemCount} articles)</span>
                  <strong>{formatXaf(cart.subtotal)}</strong>
                </div>
                <div className="cart-summary__row">
                  <span>Frais de livraison</span>
                  <strong>{formatXaf(deliveryFee)}</strong>
                </div>
                {discount > 0 && (
                  <div className="cart-summary__row">
                    <span>Réduction ({promo.code})</span>
                    <strong>− {formatXaf(discount)}</strong>
                  </div>
                )}
                <div className="checkout-promo">
                  <input
                    aria-label="Code promo"
                    onChange={(event) => setPromoInput(event.target.value)}
                    placeholder="Code promo"
                    value={promoInput}
                  />
                  <Button onClick={applyPromo} variant="outline">
                    Appliquer
                  </Button>
                </div>
                <div className="cart-summary__total">
                  <span>Total à payer</span>
                  <AnimatedNumber
                    className="cart-summary__total-value"
                    duration={400}
                    format={formatXaf}
                    value={total}
                  />
                </div>
                <fieldset className="checkout-block">
                  <legend>Paiement</legend>
                  <label className="checkout-choice">
                    <input
                      checked={paymentMethod === 'ONLINE'}
                      name="payment"
                      onChange={() => setPaymentMethod('ONLINE')}
                      type="radio"
                    />
                    Paiement en ligne (Mobile Money simulé)
                  </label>
                  {cashAllowed && (
                    <label className="checkout-choice">
                      <input
                        checked={paymentMethod === 'CASH'}
                        name="payment"
                        onChange={() => setPaymentMethod('CASH')}
                        type="radio"
                      />
                      Paiement à la livraison (espèces)
                    </label>
                  )}
                </fieldset>
                <Button
                  className="cart-checkout-button"
                  disabled={hasUnavailable}
                  loading={submitting}
                  type="submit"
                >
                  Valider la commande
                </Button>
                <p className="cart-summary__note">
                  Les prix sont recalculés et figés par le serveur à la validation.
                </p>
              </aside>
            </form>
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}
