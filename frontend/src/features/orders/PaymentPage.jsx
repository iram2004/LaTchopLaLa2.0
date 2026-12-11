// Paiement Mobile Money (Orange Money / MTN MoMo) : choix de l'operateur, numero, demande envoyee
// au telephone, validation, issue. En mode demonstration, aucun argent reel n'est transfere.
// Le montant vient du serveur (commande) ; aucun code PIN n'est jamais demande ici.
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AuthHeader, Footer } from '../catalog/LandingPage.jsx';
import { api, formatXaf } from '../../shared/api/client.js';
import { AnimatedCheck } from '../../shared/components/AnimatedCheck.jsx';
import { Button } from '../../shared/components/Button.jsx';
import { Icon } from '../../shared/components/Icon.jsx';
import '../client/client.css';

const SCENARIO_LABELS = {
  SUCCESS: 'Paiement réussi',
  FAILED: 'Échec (refus opérateur)',
  INSUFFICIENT_BALANCE: 'Solde insuffisant',
  PENDING: 'En attente (pas de réponse)',
  EXPIRED: 'Expiré',
  CANCELLED: 'Annulé sur le téléphone',
};

const STATUS_LABELS = {
  PENDING: 'En attente de validation',
  SUCCEEDED: 'Paiement réussi',
  FAILED: 'Paiement échoué',
  EXPIRED: 'Paiement expiré',
  CANCELLED: 'Paiement annulé',
};

const ACTIVE = ['INITIATED', 'PENDING'];

function useCountdown(expiresAt) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!expiresAt) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [expiresAt]);
  if (!expiresAt) return null;
  const left = Math.max(0, Math.round((new Date(expiresAt).getTime() - now) / 1000));
  return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
}

export function PaymentPage() {
  const { orderId } = useParams();
  const navigate = useNavigate();
  const [config, setConfig] = useState(null);
  const [order, setOrder] = useState(null);
  const [provider, setProvider] = useState('orange');
  const [phone, setPhone] = useState('');
  const [scenario, setScenario] = useState('SUCCESS');
  const [payment, setPayment] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const countdown = useCountdown(
    payment && ACTIVE.includes(payment.status) ? payment.expiresAt : null,
  );

  useEffect(() => {
    Promise.all([api('/payments/config'), api(`/orders/${orderId}`)])
      .then(([cfg, ord]) => {
        setConfig(cfg);
        setOrder(ord);
      })
      .catch((err) => setError(err.message));
  }, [orderId]);

  const run = useCallback(async (operation) => {
    setBusy(true);
    setError('');
    try {
      await operation();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }, []);

  function submit(event) {
    event.preventDefault();
    run(async () => {
      try {
        const created = await api('/payments', {
          method: 'POST',
          body: {
            orderId,
            provider,
            phoneNumber: phone,
            ...(config?.scenariosEnabled && { scenario }),
          },
        });
        setPayment(created);
      } catch (err) {
        // Un paiement est deja en cours pour cette commande : on le reprend.
        if (err.status === 409 && err.details?.paymentId) {
          setPayment(await api(`/payments/${err.details.paymentId}`));
          return;
        }
        throw err;
      }
    });
  }

  const confirm = () =>
    run(async () => setPayment(await api(`/payments/${payment.id}/confirm`, { method: 'POST' })));
  const cancel = () =>
    run(async () => setPayment(await api(`/payments/${payment.id}/cancel`, { method: 'POST' })));
  const refresh = () =>
    run(async () => {
      const status = await api(`/payments/${payment.id}/status`);
      setPayment((current) => ({ ...current, ...status }));
    });

  const succeeded = payment?.status === 'SUCCEEDED';
  const failed = payment && !ACTIVE.includes(payment.status) && !succeeded;

  return (
    <>
      <AuthHeader onAuthClick={() => navigate('/connexion')} />
      <main className="cart-page lt-app lt-page">
        <div className="page-container cart-page__container payment-page">
          {config?.demoBanner && (
            <p className="payment-demo-banner" role="note">
              {config.demoBanner}
            </p>
          )}
          <h1>Payer ma commande</h1>
          {order && (
            <p className="payment-page__amount">
              Commande <strong>{order.number}</strong> · Montant à payer{' '}
              <strong>{formatXaf(order.total)}</strong>
            </p>
          )}
          {error && (
            <p className="cart-feedback cart-feedback--error" role="alert">
              {error}
            </p>
          )}

          {order && order.status !== 'PENDING_PAYMENT' && !payment && (
            <div className="order-callout">
              Cette commande n’est plus en attente de paiement.{' '}
              <Link to={`/commandes/${orderId}`}>Voir le suivi</Link>
            </div>
          )}

          {order?.status === 'PENDING_PAYMENT' && !payment && config && (
            <form className="payment-form" onSubmit={submit}>
              <fieldset className="payment-form__providers">
                <legend>Moyen de paiement</legend>
                {config.providers.map((item) => (
                  <label
                    className={`payment-provider payment-provider--${item.code}${
                      provider === item.code ? ' is-selected' : ''
                    }`}
                    key={item.code}
                  >
                    <input
                      checked={provider === item.code}
                      name="provider"
                      onChange={() => setProvider(item.code)}
                      type="radio"
                      value={item.code}
                    />
                    <span>{item.label}</span>
                  </label>
                ))}
              </fieldset>
              <label className="payment-form__field">
                Numéro {provider === 'orange' ? 'Orange Money' : 'MTN MoMo'}
                <span className="payment-form__phone">
                  <span>+237</span>
                  <input
                    autoComplete="tel-national"
                    inputMode="tel"
                    onChange={(event) => setPhone(event.target.value)}
                    placeholder={provider === 'orange' ? '6 90 00 00 00' : '6 70 00 00 00'}
                    required
                    value={phone}
                  />
                </span>
              </label>
              {config.scenariosEnabled && (
                <label className="payment-form__field">
                  Scénario de test (démonstration)
                  <select onChange={(event) => setScenario(event.target.value)} value={scenario}>
                    {config.scenarios.map((code) => (
                      <option key={code} value={code}>
                        {SCENARIO_LABELS[code] ?? code}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <p className="cart-summary__note">
                Vous recevrez une demande de paiement sur votre téléphone. Ne communiquez jamais
                votre code PIN : LaTchopLaLa ne vous le demandera jamais.
              </p>
              <Button loading={busy} type="submit">
                Payer {order ? formatXaf(order.total) : ''}
              </Button>
            </form>
          )}

          {payment && (
            <section
              aria-live="polite"
              className={`payment-status payment-status--${payment.status.toLowerCase()}`}
            >
              <div className="payment-status__heading">
                {succeeded ? (
                  <AnimatedCheck size={48} />
                ) : (
                  <span aria-hidden="true" className="payment-status__icon">
                    <Icon name={failed ? 'alert' : 'clock'} size={24} />
                  </span>
                )}
                <h2>{STATUS_LABELS[payment.status] ?? payment.status}</h2>
              </div>
              <dl>
                <div>
                  <dt>Référence</dt>
                  <dd>{payment.transactionReference}</dd>
                </div>
                <div>
                  <dt>Opérateur</dt>
                  <dd>
                    {payment.provider === 'orange'
                      ? 'Orange Money'
                      : payment.provider === 'mtn'
                        ? 'MTN MoMo'
                        : 'Simulé'}
                  </dd>
                </div>
                {payment.phoneNumber && (
                  <div>
                    <dt>Numéro</dt>
                    <dd>{payment.phoneNumber}</dd>
                  </div>
                )}
                <div>
                  <dt>Montant</dt>
                  <dd>{formatXaf(payment.amount)}</dd>
                </div>
              </dl>

              {ACTIVE.includes(payment.status) && (
                <>
                  <p>
                    {payment.instructions ??
                      'Validez la demande de paiement sur votre téléphone, puis confirmez ici.'}
                  </p>
                  {payment.pending && (
                    <p className="cart-summary__note">
                      L’opérateur n’a pas encore répondu. Actualisez dans quelques instants ou
                      annulez.
                    </p>
                  )}
                  {countdown && <p className="payment-status__timer">Expire dans {countdown}</p>}
                  <div className="mock-payment__actions">
                    <Button loading={busy} onClick={confirm}>
                      J’ai validé sur mon téléphone
                    </Button>
                    {payment.pending && (
                      <Button disabled={busy} onClick={refresh} variant="outline">
                        Actualiser
                      </Button>
                    )}
                    <Button disabled={busy} onClick={cancel} variant="outline">
                      Annuler le paiement
                    </Button>
                  </div>
                </>
              )}

              {succeeded && (
                <>
                  <p>Votre paiement est confirmé : le restaurant a reçu votre commande.</p>
                  <Link className="button button--primary" to={`/commandes/${orderId}`}>
                    Suivre ma commande
                  </Link>
                </>
              )}

              {failed && (
                <>
                  <p>
                    {payment.failureReason ?? 'Le paiement n’a pas abouti.'} Votre commande reste en
                    attente de paiement : vous pouvez réessayer.
                  </p>
                  <div className="mock-payment__actions">
                    <Button onClick={() => setPayment(null)}>Réessayer</Button>
                    <Link className="button button--outline" to={`/commandes/${orderId}`}>
                      Voir ma commande
                    </Link>
                  </div>
                </>
              )}
            </section>
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}
