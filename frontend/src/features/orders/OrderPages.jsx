// Parcours client apres le panier : paiement simule, suivi (5 s), historique, annulation, avis.
import { useCallback, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AuthHeader, Footer } from '../catalog/LandingPage.jsx';
import { useCart } from '../cart/CartContext.jsx';
import { api, formatDateTime, formatXaf } from '../../shared/api/client.js';
import { Button } from '../../shared/components/Button.jsx';
import { Icon } from '../../shared/components/Icon.jsx';
import { usePolling } from '../../shared/hooks/usePolling.js';
import {
  DELIVERY_STATUS_LABELS,
  FINAL_FAILURE_STATUSES,
  ORDER_STATUS_LABELS,
  ORDER_STEPS,
} from '../../shared/constants/orderStatus.js';

function Shell({ children }) {
  const navigate = useNavigate();
  return (
    <>
      <AuthHeader
        onAuthClick={(intent) => navigate(intent === 'signup' ? '/inscription' : '/connexion')}
      />
      <main className="cart-page">
        <div className="page-container cart-page__container">{children}</div>
      </main>
      <Footer />
    </>
  );
}

function StatusPill({ status }) {
  const failed = FINAL_FAILURE_STATUSES.includes(status);
  return (
    <span className={`order-pill${failed ? ' order-pill--danger' : ''}`}>
      {ORDER_STATUS_LABELS[status] ?? status}
    </span>
  );
}

// Page de l'adaptateur de paiement simule : seul le webhook signe (declenche cote serveur)
// confirme le paiement ; cette page ne fait que choisir l'issue du paiement fictif.
export function MockPaymentPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const ref = params.get('ref');
  const orderId = params.get('order');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function confirm(status) {
    setBusy(true);
    setError('');
    try {
      const result = await api('/payments/mock/confirm', {
        method: 'POST',
        body: { externalRef: ref, status },
      });
      navigate(`/commandes/${orderId ?? result.orderId ?? result.order?.id ?? ''}`, {
        replace: true,
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell>
      <section className="mock-payment">
        <p className="catalog-intro__eyebrow">Paiement sécurisé (simulation)</p>
        <h1>Payer ma commande</h1>
        <p>
          Référence de paiement : <strong>{ref ?? 'inconnue'}</strong>
        </p>
        <p className="cart-summary__note">
          Environnement de test : aucun paiement réel n’est effectué. Le prestataire simulé envoie
          un webhook signé au serveur, qui seul confirme le paiement.
        </p>
        {error && (
          <p className="cart-feedback cart-feedback--error" role="alert">
            {error}
          </p>
        )}
        <div className="mock-payment__actions">
          <Button disabled={busy || !ref} onClick={() => confirm('SUCCEEDED')}>
            Simuler un paiement réussi
          </Button>
          <Button disabled={busy || !ref} onClick={() => confirm('FAILED')} variant="outline">
            Simuler un échec
          </Button>
        </div>
      </section>
    </Shell>
  );
}

function ReviewForm({ orderId, onDone }) {
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    try {
      await api(`/orders/${orderId}/review`, {
        method: 'POST',
        body: { rating, ...(comment.trim() && { comment: comment.trim() }) },
      });
      onDone();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <form className="order-review" onSubmit={submit}>
      <h2>Notez votre commande</h2>
      <div aria-label="Note sur 5" className="order-review__stars" role="radiogroup">
        {[1, 2, 3, 4, 5].map((value) => (
          <button
            aria-checked={rating === value}
            aria-label={`${value} sur 5`}
            className={value <= rating ? 'is-active' : ''}
            key={value}
            onClick={() => setRating(value)}
            role="radio"
            type="button"
          >
            ★
          </button>
        ))}
      </div>
      <textarea
        aria-label="Commentaire"
        maxLength={1000}
        onChange={(event) => setComment(event.target.value)}
        placeholder="Votre avis (facultatif)"
        value={comment}
      />
      {error && (
        <p className="cart-feedback cart-feedback--error" role="alert">
          {error}
        </p>
      )}
      <Button type="submit">Publier mon avis</Button>
    </form>
  );
}

// F-46 : suivi d'une commande, rafraichi toutes les 5 secondes.
export function OrderTrackingPage() {
  const { orderId } = useParams();
  const navigate = useNavigate();
  const { refresh: refreshCart } = useCart();
  const [order, setOrder] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    try {
      setOrder(await api(`/orders/${orderId}`));
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }, [orderId]);

  const finished =
    order &&
    (['DELIVERED', 'COLLECTED'].includes(order.status) ||
      FINAL_FAILURE_STATUSES.includes(order.status));
  usePolling(load, 5000, !finished || !order);

  async function cancel() {
    if (!window.confirm('Annuler cette commande ? Si elle est payée, elle sera remboursée.'))
      return;
    try {
      await api(`/orders/${orderId}/cancel`, { method: 'POST', body: {} });
      setMessage('Commande annulée.');
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function reorder() {
    try {
      await api(`/orders/${orderId}/reorder`, { method: 'POST', body: { confirmReplace: true } });
      await refreshCart();
      navigate('/cart');
    } catch (err) {
      setError(err.message);
    }
  }

  async function payAgain() {
    try {
      const payment = await api(`/orders/${orderId}/payment`, { method: 'POST' });
      navigate(`/mock-payment?ref=${encodeURIComponent(payment.externalRef)}&order=${orderId}`);
    } catch (err) {
      setError(err.message);
    }
  }

  if (!order) {
    return (
      <Shell>
        <p className="restaurant-feedback" role={error ? 'alert' : 'status'}>
          {error || 'Chargement de la commande…'}
        </p>
      </Shell>
    );
  }

  const steps = ORDER_STEPS[order.mode] ?? ORDER_STEPS.DELIVERY;
  const reached = new Set(order.statusHistory?.map((h) => h.status) ?? []);
  reached.add(order.status);
  const historyAt = Object.fromEntries(
    (order.statusHistory ?? []).map((h) => [h.status, h.createdAt]),
  );

  return (
    <Shell>
      <nav aria-label="Fil d’Ariane" className="restaurant-breadcrumb">
        <Link to="/commandes">Mes commandes</Link>
        <span aria-hidden="true">/</span>
        <span>N° {order.number}</span>
      </nav>
      <div className="cart-page__heading">
        <div>
          <p className="catalog-intro__eyebrow">{order.restaurant?.name}</p>
          <h1>Commande n° {order.number}</h1>
          <p>
            Passée le {formatDateTime(order.createdAt)} ·{' '}
            {order.mode === 'PICKUP' ? 'Retrait au restaurant' : 'Livraison'}
          </p>
        </div>
        <StatusPill status={order.status} />
      </div>

      {message && (
        <p className="cart-feedback cart-feedback--success" role="status">
          {message}
        </p>
      )}
      {error && (
        <p className="cart-feedback cart-feedback--error" role="alert">
          {error}
        </p>
      )}

      {order.status === 'PENDING_PAYMENT' && order.paymentMethod === 'ONLINE' && (
        <div className="order-callout">
          <strong>Paiement en attente.</strong> La commande sera transmise au restaurant après
          confirmation du paiement.
          <Button onClick={payAgain}>Payer maintenant</Button>
        </div>
      )}
      {order.status === 'PAYMENT_FAILED' && (
        <div className="order-callout order-callout--danger">
          Le paiement a échoué. Vous pouvez recommander le même panier.
        </div>
      )}
      {order.refusalReason && (
        <div className="order-callout order-callout--danger">
          <strong>Commande refusée :</strong> {order.refusalReason}. Le remboursement est déclenché
          automatiquement.
        </div>
      )}

      {order.delivery?.confirmationCode && !['DELIVERED'].includes(order.status) && (
        <div className="order-code">
          <span>Code de livraison à donner au livreur</span>
          <strong>{order.delivery.confirmationCode}</strong>
          <small>Ne le communiquez qu’à la remise de votre commande.</small>
        </div>
      )}

      <div className="cart-layout">
        <section className="cart-items">
          <h2>Suivi</h2>
          {!FINAL_FAILURE_STATUSES.includes(order.status) && (
            <ol className="order-steps">
              {steps.map((step) => (
                <li className={reached.has(step) ? 'is-done' : ''} key={step}>
                  <span aria-hidden="true" className="order-steps__dot">
                    {reached.has(step) ? <Icon name="check" size={14} /> : null}
                  </span>
                  <span>{ORDER_STATUS_LABELS[step]}</span>
                  {historyAt[step] && <small>{formatDateTime(historyAt[step])}</small>}
                </li>
              ))}
            </ol>
          )}
          {order.delivery && (
            <p className="order-delivery">
              <Icon name="truck" size={18} /> {DELIVERY_STATUS_LABELS[order.delivery.status]}
              {order.delivery.courier &&
                ` · ${order.delivery.courier.name} (${order.delivery.courier.phone})`}
            </p>
          )}
          {order.deliveryAddress && (
            <p className="order-delivery">
              <Icon name="pin" size={18} /> {order.deliveryAddress}
            </p>
          )}
          <h2>Articles</h2>
          <ul className="order-lines">
            {order.items.map((item) => (
              <li key={item.id}>
                <span>
                  {item.quantity} × {item.name}
                  {Array.isArray(item.options) && item.options.length > 0 && (
                    <small> ({item.options.map((o) => o.name).join(', ')})</small>
                  )}
                </span>
                <strong>{formatXaf(item.lineTotal)}</strong>
              </li>
            ))}
          </ul>
          {order.canReview && <ReviewForm onDone={load} orderId={order.id} />}
          {order.review && (
            <p className="order-delivery">
              Votre avis : {'★'.repeat(order.review.rating)} {order.review.comment}
            </p>
          )}
        </section>
        <aside className="cart-summary">
          <h2>Montant</h2>
          <div className="cart-summary__row">
            <span>Sous-total</span>
            <strong>{formatXaf(order.subtotal)}</strong>
          </div>
          <div className="cart-summary__row">
            <span>Livraison</span>
            <strong>{formatXaf(order.deliveryFee)}</strong>
          </div>
          {order.discount > 0 && (
            <div className="cart-summary__row">
              <span>Réduction</span>
              <strong>− {formatXaf(order.discount)}</strong>
            </div>
          )}
          <div className="cart-summary__total">
            <span>Total</span>
            <strong>{formatXaf(order.total)}</strong>
          </div>
          <p className="cart-summary__note">
            {order.paymentMethod === 'CASH' ? 'Paiement à la livraison' : 'Paiement en ligne'}
          </p>
          {order.canCancel && (
            <Button onClick={cancel} variant="outline">
              Annuler la commande
            </Button>
          )}
          {[
            'DELIVERED',
            'COLLECTED',
            'PAYMENT_FAILED',
            'CANCELLED',
            'REFUSED',
            'REFUNDED',
          ].includes(order.status) && (
            <Button onClick={reorder} variant="secondary">
              Commander à nouveau
            </Button>
          )}
        </aside>
      </div>
    </Shell>
  );
}

// F-50 : historique des commandes du client.
export function OrdersHistoryPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  usePolling(
    () =>
      api('/orders', { query: { size: 50 } })
        .then(setData)
        .catch((err) => setError(err.message)),
    10000,
  );

  return (
    <Shell>
      <div className="cart-page__heading">
        <div>
          <p className="catalog-intro__eyebrow">Votre compte</p>
          <h1>Mes commandes</h1>
        </div>
        <Button href="/restaurants" variant="outline">
          Commander
        </Button>
      </div>
      {error && (
        <p className="cart-feedback cart-feedback--error" role="alert">
          {error}
        </p>
      )}
      {!data && !error && <p role="status">Chargement…</p>}
      {data && data.items.length === 0 && (
        <section className="cart-empty">
          <h2>Aucune commande pour le moment</h2>
          <Button href="/restaurants">Explorer les restaurants</Button>
        </section>
      )}
      {data && data.items.length > 0 && (
        <ul className="orders-list">
          {data.items.map((order) => (
            <li key={order.id}>
              <Link className="orders-list__item" to={`/commandes/${order.id}`}>
                <span>
                  <strong>{order.restaurant?.name}</strong>
                  <small>
                    N° {order.number} · {formatDateTime(order.createdAt)}
                  </small>
                </span>
                <StatusPill status={order.status} />
                <strong>{formatXaf(order.total)}</strong>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Shell>
  );
}
