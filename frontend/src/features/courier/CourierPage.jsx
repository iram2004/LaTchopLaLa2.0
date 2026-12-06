// Espace livreur (maquette « interfaces pro ») branche sur l'API :
// disponibilite, courses de la zone (F-43, premier qui accepte), statuts et code a 4 chiffres (F-45).
import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../shared/components/Button.jsx';
import { Icon } from '../../shared/components/Icon.jsx';
import { api, formatDateTime, formatXaf } from '../../shared/api/client.js';
import { usePolling } from '../../shared/hooks/usePolling.js';
import { useAuth } from '../../app/providers.jsx';
import { ORDER_STATUS_LABELS } from '../../shared/constants/orderStatus.js';

const tabs = [
  { id: 'courses', label: 'Courses', icon: 'truck' },
  { id: 'active', label: 'En cours', icon: 'clock' },
  { id: 'history', label: 'Historique', icon: 'check' },
  { id: 'profile', label: 'Profil', icon: 'shield' },
];

function initials(name = '') {
  return name
    .split(' ')
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

function StatusMark({ children, kind = 'positive' }) {
  return (
    <span className={`courier-status courier-status--${kind}`}>
      <Icon name={kind === 'error' ? 'close' : 'check'} size={15} />
      {children}
    </span>
  );
}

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

function OfferCard({ delivery, onAccept, disabled }) {
  const { order } = delivery;
  return (
    <article className="courier-offer">
      <div className="courier-offer__topline">
        <span className="courier-offer__label">Course proposée</span>
        <StatusMark kind={order.paymentMethod === 'CASH' ? 'warning' : 'positive'}>
          {paymentLabel(order)}
        </StatusMark>
      </div>
      <h2>{order.restaurant.name}</h2>
      <p className="courier-offer__number">
        Commande n° {order.number} · {ORDER_STATUS_LABELS[order.status]}
      </p>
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
        onClick={() => onAccept(delivery)}
      >
        Accepter la course <Icon name="arrowRight" size={18} />
      </Button>
    </article>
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
    <ol aria-label="Étapes de livraison" className="courier-progress">
      {STAGES.map((step, index) => (
        <li className={index <= activeIndex ? 'is-complete' : ''} key={step.id}>
          <span aria-hidden="true" className="courier-progress__dot">
            {index < activeIndex ? <Icon name="check" size={14} /> : index + 1}
          </span>
          <span>{step.label}</span>
        </li>
      ))}
    </ol>
  );
}

function ActiveCourse({ delivery, onStatus, onConfirm }) {
  const { order } = delivery;
  const [code, setCode] = useState('');
  const [cashCollected, setCashCollected] = useState(false);
  const codeIsValid = /^\d{4}$/.test(code);
  const isCash = order.paymentMethod === 'CASH';

  return (
    <section aria-labelledby="courier-active-title" className="courier-panel courier-active">
      <div className="courier-panel__heading">
        <div>
          <p className="courier-eyebrow">Commande n° {order.number}</p>
          <h2 id="courier-active-title">{order.restaurant.name}</h2>
        </div>
        <StatusMark kind="warning">
          {STAGES.find((s) => s.id === delivery.status)?.label}
        </StatusMark>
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
        <StatusMark kind={isCash ? 'warning' : 'positive'}>{paymentLabel(order)}</StatusMark>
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
            onClick={() => onStatus(delivery, 'PICKED_UP')}
          >
            Confirmer la récupération <Icon name="arrowRight" size={19} />
          </Button>
        </>
      )}
      {delivery.status === 'PICKED_UP' && (
        <Button
          className="courier-primary-action courier-primary-action--large"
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
            <label className="checkout-choice">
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
            onClick={() => onConfirm(delivery, code, isCash ? cashCollected : undefined)}
          >
            Confirmer la livraison <Icon name="check" size={19} />
          </Button>
        </div>
      )}
    </section>
  );
}

export function CourierPage() {
  const navigate = useNavigate();
  const { user, logout, reloadUser } = useAuth();
  const [tab, setTab] = useState('courses');
  const [available, setAvailable] = useState(Boolean(user?.isAvailable));
  const [offers, setOffers] = useState([]);
  const [active, setActive] = useState([]);
  const [history, setHistory] = useState([]);
  const [feedback, setFeedback] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [availableData, activeData] = await Promise.all([
      api('/deliveries/available', { query: { size: 50 } }),
      api('/deliveries/mine', { query: { active: 'true', size: 20 } }),
    ]);
    setOffers(availableData.items);
    setAvailable(Boolean(availableData.isAvailable));
    setActive(activeData.items);
  }, []);

  usePolling(
    () => load().catch((error) => setFeedback({ kind: 'error', text: error.message })),
    5000,
  );

  async function loadHistory() {
    try {
      const data = await api('/deliveries/mine', { query: { active: 'false', size: 50 } });
      setHistory(data.items);
    } catch (error) {
      setFeedback({ kind: 'error', text: error.message });
    }
  }

  async function run(action, success, nextTab) {
    setBusy(true);
    setFeedback(null);
    try {
      await action();
      if (success) setFeedback({ kind: 'success', text: success });
      if (nextTab) setTab(nextTab);
      await load();
    } catch (error) {
      setFeedback({ kind: 'error', text: error.message });
      await load().catch(() => null);
    } finally {
      setBusy(false);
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
    <main className="courier-app">
      <header className="courier-header">
        <a aria-label="LaTchopLaLa, accueil" className="courier-brand" href="/">
          <img alt="LaTchop Là Là" height="46" src="/latchoplala-logo.jpeg" width="146" />
        </a>
        <div className="courier-header__profile">
          <span className="courier-avatar" aria-hidden="true">
            {initials(user?.name)}
          </span>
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
            {!available && (
              <div className="courier-empty courier-empty--notice">
                <strong>Vous êtes hors ligne</strong>
                <p>Activez votre disponibilité pour accepter des courses.</p>
              </div>
            )}
            {offers.length > 0 ? (
              <div className="courier-offer-list">
                {offers.map((delivery) => (
                  <OfferCard
                    delivery={delivery}
                    disabled={busy || !available}
                    key={delivery.id}
                    onAccept={accept}
                  />
                ))}
              </div>
            ) : (
              <div className="courier-empty">
                <span aria-hidden="true" className="courier-empty__icon">
                  <Icon name="truck" size={25} />
                </span>
                <h2>Aucune course pour le moment</h2>
                <p>
                  Les nouvelles propositions de votre zone apparaîtront ici (actualisation toutes
                  les 5 s).
                </p>
              </div>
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
            {active.length ? (
              active.map((delivery) => (
                <ActiveCourse
                  delivery={delivery}
                  key={delivery.id}
                  onConfirm={confirm}
                  onStatus={changeStatus}
                />
              ))
            ) : (
              <div className="courier-empty">
                <span aria-hidden="true" className="courier-empty__icon">
                  <Icon name="clock" size={25} />
                </span>
                <h2>Aucune course en cours</h2>
                <p>Acceptez une course disponible pour commencer votre tournée.</p>
                <Button onClick={() => setTab('courses')} variant="outline">
                  Voir les courses
                </Button>
              </div>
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
            </div>
            {history.length ? (
              <div className="courier-history-list">
                {history.map((delivery) => (
                  <article className="courier-history-item" key={delivery.id}>
                    <span className="courier-history-item__icon">
                      <Icon name="check" size={19} />
                    </span>
                    <div>
                      <strong>{delivery.order.restaurant.name}</strong>
                      <span>
                        Commande n° {delivery.order.number} · {formatDateTime(delivery.deliveredAt)}
                      </span>
                      <span>{delivery.order.deliveryAddress}</span>
                    </div>
                    <StatusMark>Livrée</StatusMark>
                  </article>
                ))}
              </div>
            ) : (
              <div className="courier-empty">
                <h2>Aucune livraison terminée</h2>
                <p>Vos courses terminées apparaîtront ici.</p>
              </div>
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
            <div className="courier-panel courier-profile">
              <span className="courier-avatar courier-avatar--large" aria-hidden="true">
                {initials(user?.name)}
              </span>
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
            </div>
            <button className="courier-logout" onClick={handleLogout} type="button">
              Se déconnecter
            </button>
          </section>
        )}
      </div>

      <nav aria-label="Navigation livreur" className="courier-bottom-nav">
        {tabs.map((item) => (
          <button
            aria-current={tab === item.id ? 'page' : undefined}
            className={tab === item.id ? 'is-active' : ''}
            key={item.id}
            onClick={() => {
              setTab(item.id);
              setFeedback(null);
              if (item.id === 'history') loadHistory();
            }}
            type="button"
          >
            <Icon name={item.icon} size={21} />
            <span>{item.label}</span>
            {item.id === 'active' && active.length > 0 && (
              <span className="courier-nav-badge">{active.length}</span>
            )}
          </button>
        ))}
      </nav>
    </main>
  );
}
