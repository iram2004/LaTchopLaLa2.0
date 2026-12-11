// Espace livreur (maquette « interfaces pro ») branche sur l'API :
// disponibilite, courses de la zone (F-43, premier qui accepte), statuts et code a 4 chiffres (F-45).
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Avatar } from '../../shared/components/Avatar.jsx';
import { Button } from '../../shared/components/Button.jsx';
import { Card } from '../../shared/components/Card.jsx';
import { EmptyState } from '../../shared/components/EmptyState.jsx';
import { Icon } from '../../shared/components/Icon.jsx';
import { PageTransition } from '../../shared/components/PageTransition.jsx';
import { ProgressRing } from '../../shared/components/ProgressRing.jsx';
import { ProgressSteps } from '../../shared/components/ProgressSteps.jsx';
import { SkeletonList } from '../../shared/components/Skeleton.jsx';
import { StatusBadge } from '../../shared/components/StatusBadge.jsx';
import { useToast } from '../../shared/components/Toast.jsx';
import { api, formatDateTime, formatXaf } from '../../shared/api/client.js';
import { usePolling } from '../../shared/hooks/usePolling.js';
import { useAuth } from '../../app/providers.jsx';
import { ORDER_STATUS_LABELS } from '../../shared/constants/orderStatus.js';
import './courier.css';

const tabs = [
  { id: 'courses', label: 'Courses', icon: 'truck' },
  { id: 'active', label: 'En cours', icon: 'clock' },
  { id: 'history', label: 'Historique', icon: 'check' },
  { id: 'profile', label: 'Profil', icon: 'shield' },
];

// Echelle de l'anneau d'attente : plein apres 10 minutes (indicatif, la course n'expire pas).
const WAIT_SCALE_MS = 10 * 60 * 1000;

function Feedback({ children, kind = 'success' }) {
  return (
    <p
      className={`courier-feedback courier-feedback--${kind}`}
      role={kind === 'error' ? 'alert' : 'status'}
    >
      {children}
    </p>
  );
}

function paymentLabel(order) {
  return order.paymentMethod === 'CASH'
    ? `À encaisser : ${formatXaf(order.total)}`
    : 'Payée en ligne';
}

// Horloge locale (rafraichie chaque seconde) pour l'anneau d'attente.
function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}

// Anneau circulaire : temps ecoule depuis la proposition de la course.
function WaitingRing({ since }) {
  const now = useNow();
  const elapsed = Math.max(0, now - new Date(since).getTime());
  const minutes = Math.floor(elapsed / 60000);
  const seconds = Math.floor((elapsed % 60000) / 1000);
  const label = minutes >= 60 ? '+1 h' : `${minutes}:${String(seconds).padStart(2, '0')}`;
  return (
    <span className="courier-wait">
      <ProgressRing
        label={label}
        size={54}
        title={`Course en attente depuis ${minutes} minute${minutes > 1 ? 's' : ''}`}
        value={elapsed / WAIT_SCALE_MS}
      />
      <small aria-hidden="true">en attente</small>
    </span>
  );
}

function OfferCard({ delivery, onAccept, disabled, loading, index }) {
  const { order } = delivery;
  return (
    <Card
      accent="orange"
      as="article"
      className="courier-offer"
      padded={false}
      staggerIndex={index}
    >
      <div className="courier-offer__topline">
        <div>
          <span className="courier-offer__label">Course proposée</span>
          <h2>{order.restaurant.name}</h2>
          <p className="courier-offer__number">
            Commande n° {order.number} · {ORDER_STATUS_LABELS[order.status]}
          </p>
        </div>
        <WaitingRing since={delivery.createdAt} />
      </div>
      <StatusBadge tone={order.paymentMethod === 'CASH' ? 'pending' : 'success'}>
        {paymentLabel(order)}
      </StatusBadge>
      <div className="courier-route" aria-label="Trajet de la course">
        <div className="courier-route__point">
          <span
            className="courier-route__marker courier-route__marker--pickup"
            aria-hidden="true"
          />
          <div>
            <span className="courier-route__caption">Retrait</span>
            <strong>
              {order.restaurant.name} · {order.restaurant.deliveryZone ?? 'Zone non précisée'}
            </strong>
          </div>
        </div>
        <div className="courier-route__point">
          <span
            className="courier-route__marker courier-route__marker--delivery"
            aria-hidden="true"
          />
          <div>
            <span className="courier-route__caption">Livraison</span>
            <strong>{order.deliveryAddress}</strong>
          </div>
        </div>
      </div>
      <div className="courier-offer__details">
        <span>
          <Icon name="clock" size={17} /> Proposée {formatDateTime(delivery.createdAt)}
        </span>
        <strong>{formatXaf(order.total)}</strong>
      </div>
      <Button
        className="courier-primary-action"
        disabled={disabled}
        loading={loading}
        onClick={() => onAccept(delivery)}
      >
        Accepter la course <Icon name="arrowRight" size={18} />
      </Button>
    </Card>
  );
}

const STAGES = [
  { id: 'ACCEPTED', label: 'À récupérer' },
  { id: 'PICKED_UP', label: 'Récupérée' },
  { id: 'DELIVERING', label: 'En livraison' },
  { id: 'DELIVERED', label: 'Livrée' },
];

function DeliveryProgress({ status }) {
  const activeIndex = STAGES.findIndex((step) => step.id === status);
  return (
    <div className="courier-progress-wrap">
      <ProgressSteps
        currentIndex={activeIndex}
        finished={status === 'DELIVERED'}
        label="Étapes de livraison"
        steps={STAGES}
      />
    </div>
  );
}

function ActiveCourse({ delivery, onStatus, onConfirm, busy }) {
  const { order } = delivery;
  const [code, setCode] = useState('');
  const [cashCollected, setCashCollected] = useState(false);
  const codeIsValid = /^\d{4}$/.test(code);
  const isCash = order.paymentMethod === 'CASH';

  return (
    <Card
      accent="green"
      aria-labelledby="courier-active-title"
      as="section"
      className="courier-panel courier-active"
      padded={false}
      panel
    >
      <div className="courier-panel__heading">
        <div>
          <p className="courier-eyebrow">Commande n° {order.number}</p>
          <h2 id="courier-active-title">{order.restaurant.name}</h2>
        </div>
        <StatusBadge tone="pending">
          {STAGES.find((s) => s.id === delivery.status)?.label}
        </StatusBadge>
      </div>
      <DeliveryProgress status={delivery.status} />
      <div className="courier-active__address">
        <span className="courier-active__icon">
          <Icon name="pin" size={19} />
        </span>
        <div>
          <span className="courier-route__caption">Adresse de livraison</span>
          <strong>{order.deliveryAddress}</strong>
        </div>
      </div>
      {order.client?.phone && (
        <a className="courier-contact" href={`tel:${order.client.phone.replaceAll(' ', '')}`}>
          <Icon name="phone" size={18} /> Appeler {order.client.name} · {order.client.phone}
        </a>
      )}
      {order.note && (
        <p className="courier-customer-note">
          <strong>Note du client :</strong> {order.note}
        </p>
      )}
      <div className="courier-active__payment">
        <StatusBadge tone={isCash ? 'pending' : 'success'}>{paymentLabel(order)}</StatusBadge>
        <span>Commande : {ORDER_STATUS_LABELS[order.status]}</span>
      </div>
      {delivery.status === 'ACCEPTED' && (
        <>
          {order.status !== 'READY' && (
            <p className="courier-customer-note">
              La commande n’est pas encore prête au restaurant.
            </p>
          )}
          <Button
            className="courier-primary-action courier-primary-action--large"
            disabled={order.status !== 'READY'}
            loading={busy}
            onClick={() => onStatus(delivery, 'PICKED_UP')}
          >
            Confirmer la récupération <Icon name="arrowRight" size={19} />
          </Button>
        </>
      )}
      {delivery.status === 'PICKED_UP' && (
        <Button
          className="courier-primary-action courier-primary-action--large"
          loading={busy}
          onClick={() => onStatus(delivery, 'DELIVERING')}
        >
          Partir vers le client <Icon name="arrowRight" size={19} />
        </Button>
      )}
      {delivery.status === 'DELIVERING' && (
        <div className="courier-code-entry">
          <label htmlFor="delivery-code">Code de livraison à 4 chiffres</label>
          <input
            aria-describedby="delivery-code-hint"
            autoComplete="one-time-code"
            id="delivery-code"
            inputMode="numeric"
            maxLength={4}
            onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 4))}
            pattern="[0-9]{4}"
            placeholder="0000"
            value={code}
          />
          <span id="delivery-code-hint">
            Demandez le code au client à la remise ({5 - (delivery.codeAttempts ?? 0)} essai(s)
            restant(s)).
          </span>
          {isCash && (
            <label className="checkout-choice courier-cash-check">
              <input
                checked={cashCollected}
                onChange={(event) => setCashCollected(event.target.checked)}
                type="checkbox"
              />
              J’ai encaissé {formatXaf(order.total)} en espèces
            </label>
          )}
          <Button
            className="courier-primary-action courier-primary-action--large"
            disabled={!codeIsValid || (isCash && !cashCollected)}
            loading={busy}
            onClick={() => onConfirm(delivery, code, isCash ? cashCollected : undefined)}
          >
            Confirmer la livraison <Icon name="check" size={19} />
          </Button>
        </div>
      )}
    </Card>
  );
}

export function CourierPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const { user, logout, reloadUser } = useAuth();
  const [tab, setTab] = useState('courses');
  const [available, setAvailable] = useState(Boolean(user?.isAvailable));
  const [offers, setOffers] = useState([]);
  const [active, setActive] = useState([]);
  const [history, setHistory] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  // Erreur de rafraichissement (persistante tant que l'API ne repond pas) ; les retours
  // d'action passent par des toasts.
  const [feedback, setFeedback] = useState(null);
  const [busy, setBusy] = useState(false);
  const [actingId, setActingId] = useState(null);

  const load = useCallback(async () => {
    const [availableData, activeData] = await Promise.all([
      api('/deliveries/available', { query: { size: 50 } }),
      api('/deliveries/mine', { query: { active: 'true', size: 20 } }),
    ]);
    setOffers(availableData.items);
    setAvailable(Boolean(availableData.isAvailable));
    setActive(activeData.items);
    setLoaded(true);
  }, []);

  usePolling(
    () =>
      load()
        .then(() => setFeedback(null))
        .catch((error) => setFeedback({ kind: 'error', text: error.message })),
    5000,
  );

  async function loadHistory() {
    try {
      const data = await api('/deliveries/mine', { query: { active: 'false', size: 50 } });
      setHistory(data.items);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setHistoryLoaded(true);
    }
  }

  async function run(action, success, nextTab, id = null) {
    setBusy(true);
    setActingId(id);
    try {
      await action();
      if (success) toast.success(success);
      if (nextTab) setTab(nextTab);
      await load();
    } catch (error) {
      toast.error(error.message);
      await load().catch(() => null);
    } finally {
      setBusy(false);
      setActingId(null);
    }
  }

  const toggleAvailability = () =>
    run(
      async () => {
        await api('/deliveries/availability', {
          method: 'PATCH',
          body: { isAvailable: !available },
        });
        await reloadUser().catch(() => null);
      },
      available ? 'Vous êtes maintenant hors ligne.' : 'Vous êtes maintenant en ligne.',
    );

  const accept = (delivery) =>
    run(
      () => api(`/deliveries/${delivery.id}/accept`, { method: 'POST' }),
      `Course n° ${delivery.order.number} acceptée.`,
      'active',
      delivery.id,
    );

  const changeStatus = (delivery, status) =>
    run(
      () => api(`/deliveries/${delivery.id}/status`, { method: 'PATCH', body: { status } }),
      status === 'PICKED_UP' ? 'Récupération confirmée.' : 'Livraison en cours.',
    );

  const confirm = (delivery, confirmationCode, cashCollected) =>
    run(
      async () => {
        await api(`/deliveries/${delivery.id}/confirm`, {
          method: 'POST',
          body: { confirmationCode, ...(cashCollected !== undefined && { cashCollected }) },
        });
        await loadHistory();
      },
      `Livraison de la commande n° ${delivery.order.number} confirmée.`,
      'history',
    );

  async function handleLogout() {
    await logout();
    navigate('/connexion', { replace: true });
  }

  const today = new Intl.DateTimeFormat('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date());

  return (
    <main className="courier-app lt-app">
      <header className="courier-header">
        <a aria-label="LaTchopLaLa, accueil" className="courier-brand" href="/">
          <img alt="LaTchop Là Là" height="46" src="/latchoplala-logo.jpeg" width="146" />
        </a>
        <div className="courier-header__profile">
          <Avatar name={user?.name} size={42} />
          <span>
            <strong>{user?.name}</strong>
            <small>Livreur · {user?.zone ?? 'zone non définie'}</small>
          </span>
        </div>
        <button
          aria-pressed={available}
          className={`courier-availability${available ? ' is-online' : ''}`}
          disabled={busy}
          onClick={toggleAvailability}
          type="button"
        >
          <span aria-hidden="true" className="courier-availability__dot" />
          {available ? 'En ligne' : 'Hors ligne'}
          <span aria-hidden="true" className="courier-availability__switch" />
        </button>
      </header>

      <div className="courier-content">
        {feedback && <Feedback kind={feedback.kind}>{feedback.text}</Feedback>}
        <PageTransition key={tab}>
          {tab === 'courses' && (
            <section aria-labelledby="courier-offers-title">
              <div className="courier-page-heading">
                <div>
                  <p className="courier-eyebrow">{today}</p>
                  <h1 id="courier-offers-title">Courses disponibles</h1>
                </div>
                <span className="courier-count">
                  {offers.length} proposition{offers.length === 1 ? '' : 's'}
                </span>
              </div>
              {loaded && !available && (
                <Card accent="orange" className="courier-offline">
                  <span aria-hidden="true" className="courier-offline__icon">
                    <Icon name="alert" size={20} />
                  </span>
                  <div>
                    <strong>Vous êtes hors ligne</strong>
                    <p>Activez votre disponibilité pour accepter des courses.</p>
                  </div>
                </Card>
              )}
              {!loaded ? (
                <SkeletonList count={2} label="Chargement des courses…" />
              ) : offers.length > 0 ? (
                <div className="courier-offer-list">
                  {offers.map((delivery, index) => (
                    <OfferCard
                      delivery={delivery}
                      disabled={busy || !available}
                      index={index}
                      key={delivery.id}
                      loading={actingId === delivery.id}
                      onAccept={accept}
                    />
                  ))}
                </div>
              ) : (
                <Card panel>
                  <EmptyState
                    description="Les nouvelles propositions de votre zone apparaîtront ici (actualisation toutes les 5 s)."
                    illustration="deliveries"
                    title="Aucune course pour le moment"
                  />
                </Card>
              )}
            </section>
          )}

          {tab === 'active' && (
            <section aria-labelledby="courier-active-page-title">
              <div className="courier-page-heading">
                <div>
                  <p className="courier-eyebrow">Votre tournée</p>
                  <h1 id="courier-active-page-title">Course en cours</h1>
                </div>
              </div>
              {!loaded ? (
                <SkeletonList count={1} label="Chargement de la course…" />
              ) : active.length ? (
                active.map((delivery) => (
                  <ActiveCourse
                    busy={busy}
                    delivery={delivery}
                    key={delivery.id}
                    onConfirm={confirm}
                    onStatus={changeStatus}
                  />
                ))
              ) : (
                <Card panel>
                  <EmptyState
                    action={
                      <Button onClick={() => setTab('courses')} variant="outline">
                        Voir les courses
                      </Button>
                    }
                    description="Acceptez une course disponible pour commencer votre tournée."
                    illustration="deliveries"
                    title="Aucune course en cours"
                  />
                </Card>
              )}
            </section>
          )}

          {tab === 'history' && (
            <section aria-labelledby="courier-history-title">
              <div className="courier-page-heading">
                <div>
                  <p className="courier-eyebrow">Vos livraisons terminées</p>
                  <h1 id="courier-history-title">Historique</h1>
                </div>
                {historyLoaded && history.length > 0 && (
                  <span className="courier-count courier-count--green">
                    {history.length} livraison{history.length === 1 ? '' : 's'}
                  </span>
                )}
              </div>
              {!historyLoaded ? (
                <SkeletonList count={3} label="Chargement de l’historique…" />
              ) : history.length ? (
                <div className="courier-history-list">
                  {history.map((delivery, index) => (
                    <Card
                      as="article"
                      className="courier-history-item"
                      key={delivery.id}
                      padded={false}
                      staggerIndex={index}
                    >
                      <span className="courier-history-item__icon">
                        <Icon name="check" size={19} />
                      </span>
                      <div>
                        <strong>{delivery.order.restaurant.name}</strong>
                        <span>
                          Commande n° {delivery.order.number} ·{' '}
                          {formatDateTime(delivery.deliveredAt)}
                        </span>
                        <span>{delivery.order.deliveryAddress}</span>
                      </div>
                      <StatusBadge tone="success">Livrée</StatusBadge>
                    </Card>
                  ))}
                </div>
              ) : (
                <Card panel>
                  <EmptyState
                    description="Vos courses terminées apparaîtront ici."
                    illustration="orders"
                    title="Aucune livraison terminée"
                  />
                </Card>
              )}
            </section>
          )}

          {tab === 'profile' && (
            <section aria-labelledby="courier-profile-title">
              <div className="courier-page-heading">
                <div>
                  <p className="courier-eyebrow">Votre compte</p>
                  <h1 id="courier-profile-title">Profil</h1>
                </div>
              </div>
              <Card accent="green" className="courier-panel courier-profile" padded={false} panel>
                <Avatar name={user?.name} size={64} />
                <div>
                  <h2>{user?.name}</h2>
                  <p>
                    Livreur · {user?.zone ?? 'zone non définie'} · {user?.email}
                  </p>
                  {user?.phone && (
                    <a href={`tel:${user.phone}`}>
                      <Icon name="phone" size={17} /> {user.phone}
                    </a>
                  )}
                </div>
              </Card>
              <button className="courier-logout" onClick={handleLogout} type="button">
                <Icon name="logout" size={18} /> Se déconnecter
              </button>
            </section>
          )}
        </PageTransition>
      </div>

      <nav aria-label="Navigation livreur" className="courier-bottom-nav">
        {tabs.map((item) => (
          <button
            aria-current={tab === item.id ? 'page' : undefined}
            className={tab === item.id ? 'is-active' : ''}
            key={item.id}
            onClick={() => {
              setTab(item.id);
              if (item.id === 'history') loadHistory();
            }}
            type="button"
          >
            <Icon name={item.icon} size={21} />
            <span>{item.label}</span>
            {item.id === 'active' && active.length > 0 && (
              <span className="courier-nav-badge motion-safe:animate-lt-bump" key={active.length}>
                {active.length}
              </span>
            )}
          </button>
        ))}
      </nav>
    </main>
  );
}
