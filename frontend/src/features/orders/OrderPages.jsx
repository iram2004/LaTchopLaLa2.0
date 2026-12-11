// Parcours client apres le panier : paiement simule, suivi (5 s), historique, annulation, avis.
import { useCallback, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AuthHeader, Footer } from '../catalog/LandingPage.jsx';
import { useCart } from '../cart/CartContext.jsx';
import { api, formatDateTime, formatXaf } from '../../shared/api/client.js';
import { Button } from '../../shared/components/Button.jsx';
import { Card } from '../../shared/components/Card.jsx';
import { EmptyState } from '../../shared/components/EmptyState.jsx';
import { Icon } from '../../shared/components/Icon.jsx';
import { Modal } from '../../shared/components/Modal.jsx';
import { ProgressSteps } from '../../shared/components/ProgressSteps.jsx';
import { SkeletonList } from '../../shared/components/Skeleton.jsx';
import { ORDER_STATUS_TONES, StatusBadge } from '../../shared/components/StatusBadge.jsx';
import { staggerProps } from '../../shared/components/stagger.js';
import { useToast } from '../../shared/components/Toast.jsx';
import '../client/client.css';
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
      <main className="cart-page lt-app lt-page">
        <div className="page-container cart-page__container">{children}</div>
      </main>
      <Footer />
    </>
  );
}

function StatusPill({ status }) {
  return (
    <StatusBadge className="order-pill" tone={ORDER_STATUS_TONES[status] ?? 'neutral'}>
      {ORDER_STATUS_LABELS[status] ?? status}
    </StatusBadge>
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
          <Button disabled={!ref} loading={busy} onClick={() => confirm('SUCCEEDED')}>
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
  const toast = useToast();
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setSending(true);
    try {
      await api(`/orders/${orderId}/review`, {
        method: 'POST',
        body: { rating, ...(comment.trim() && { comment: comment.trim() }) },
      });
      toast.success('Merci ! Votre avis est publié.');
      onDone();
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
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
      <Button loading={sending} type="submit">
        Publier mon avis
      </Button>
    </form>
  );
}

// F-46 : suivi d'une commande, rafraichi toutes les 5 secondes.
export function OrderTrackingPage() {
  const { orderId } = useParams();
  const navigate = useNavigate();
  const { refresh: refreshCart } = useCart();
  const toast = useToast();
  const [order, setOrder] = useState(null);
  // Erreur de chargement (rafraichissement 5 s) ; les erreurs d'action passent en toast.
  const [error, setError] = useState('');
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [busy, setBusy] = useState(false);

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
    setBusy(true);
    try {
      await api(`/orders/${orderId}/cancel`, { method: 'POST', body: {} });
      toast.success('Commande annulée.');
      load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
      setConfirmCancel(false);
    }
  }

  async function reorder() {
    setBusy(true);
    try {
      await api(`/orders/${orderId}/reorder`, { method: 'POST', body: { confirmReplace: true } });
      await refreshCart();
      navigate('/cart');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  function payAgain() {
    navigate(`/paiement/${orderId}`);
  }

  if (!order) {
    return (
      <Shell>
        {error ? (
          <Card panel>
            <EmptyState
              action={<Button href="/commandes">Voir mes commandes</Button>}
              description={error}
              illustration="orders"
              title="Commande indisponible"
            />
          </Card>
        ) : (
          <SkeletonList count={3} label="Chargement de la commande…" />
        )}
      </Shell>
    );
  }

  const steps = ORDER_STEPS[order.mode] ?? ORDER_STEPS.DELIVERY;
  const reached = new Set(order.statusHistory?.map((h) => h.status) ?? []);
  reached.add(order.status);
  const historyAt = Object.fromEntries(
    (order.statusHistory ?? []).map((h) => [h.status, h.createdAt]),
  );
  // Etape courante : la plus avancee deja atteinte (frise qui se remplit jusqu'a elle).
  const currentStep = steps.reduce((last, step, index) => (reached.has(step) ? index : last), 0);
  const trackingSteps = steps.map((step) => ({
    id: step,
    label: ORDER_STATUS_LABELS[step],
    meta: historyAt[step] ? formatDateTime(historyAt[step]) : undefined,
  }));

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
          <strong aria-label={order.delivery.confirmationCode.split('').join(' ')}>
            {order.delivery.confirmationCode.split('').map((digit, index) => (
              <span aria-hidden="true" className="order-code__digit" key={index}>
                {digit}
              </span>
            ))}
          </strong>
          <small>Ne le communiquez qu’à la remise de votre commande.</small>
        </div>
      )}

      <div className="cart-layout">
        <section className="cart-items">
          <h2>Suivi</h2>
          {!FINAL_FAILURE_STATUSES.includes(order.status) && (
            <div className="order-tracking">
              <ProgressSteps
                currentIndex={currentStep}
                finished={['DELIVERED', 'COLLECTED'].includes(order.status)}
                label="Étapes de la commande"
                steps={trackingSteps}
              />
            </div>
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
            <Button
              className="order-cancel-button"
              onClick={() => setConfirmCancel(true)}
              variant="outline"
            >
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
            <Button loading={busy} onClick={reorder} variant="secondary">
              Commander à nouveau
            </Button>
          )}
        </aside>
      </div>
      <Modal
        description="Si elle est payée, elle sera remboursée automatiquement."
        footer={
          <>
            <Button onClick={() => setConfirmCancel(false)} variant="outline">
              Garder ma commande
            </Button>
            <Button loading={busy} onClick={cancel} variant="danger">
              Annuler la commande
            </Button>
          </>
        }
        onClose={() => setConfirmCancel(false)}
        open={confirmCancel}
        title="Annuler cette commande ?"
      />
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
      {!data && !error && <SkeletonList count={4} label="Chargement de vos commandes…" />}
      {data && data.items.length === 0 && (
        <Card panel>
          <EmptyState
            action={<Button href="/restaurants">Explorer les restaurants</Button>}
            description="Vos commandes passées et en cours apparaîtront ici."
            illustration="orders"
            title="Aucune commande pour le moment"
          />
        </Card>
      )}
      {data && data.items.length > 0 && (
        <ul className="orders-list">
          {data.items.map((order, index) => (
            <li key={order.id} {...staggerProps(index)}>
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
