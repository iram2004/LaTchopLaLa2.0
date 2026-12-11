// Espace administrateur (maquette « interfaces pro ») branche sur l'API :
// F-52 validation/suspension, supervision des commandes, livraisons, paiements, reclamations, promos.
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatedNumber } from '../../shared/components/AnimatedNumber.jsx';
import { Button } from '../../shared/components/Button.jsx';
import { Card } from '../../shared/components/Card.jsx';
import { EmptyState } from '../../shared/components/EmptyState.jsx';
import { Icon } from '../../shared/components/Icon.jsx';
import { Modal } from '../../shared/components/Modal.jsx';
import { PageTransition } from '../../shared/components/PageTransition.jsx';
import { SkeletonList } from '../../shared/components/Skeleton.jsx';
import { StatCard } from '../../shared/components/StatCard.jsx';
import {
  ORDER_STATUS_TONES,
  StatusBadge as ToneBadge,
} from '../../shared/components/StatusBadge.jsx';
import { staggerProps } from '../../shared/components/stagger.js';
import { useToast } from '../../shared/components/Toast.jsx';
import { api, download, formatDateTime, formatXaf } from '../../shared/api/client.js';
import { DELIVERY_STATUS_LABELS, ORDER_STATUS_LABELS } from '../../shared/constants/orderStatus.js';
import { useAuth } from '../../app/providers.jsx';
import './admin.css';

const sections = [
  { id: 'dashboard', label: 'Tableau de bord', icon: 'chart' },
  { id: 'orders', label: 'Commandes', icon: 'receipt' },
  { id: 'partners', label: 'Partenaires', icon: 'store' },
  { id: 'deliveries', label: 'Livraisons', icon: 'truck' },
  { id: 'payments', label: 'Paiements', icon: 'wallet' },
  { id: 'claims', label: 'Réclamations', icon: 'message' },
  { id: 'promotions', label: 'Promos et réglages', icon: 'tag' },
];

const ROLE_LABELS = {
  CLIENT: 'Client',
  RESTAURATEUR: 'Restaurateur',
  COURIER: 'Livreur',
  ADMIN: 'Administrateur',
};
const ACCOUNT_LABELS = { ACTIVE: 'Actif', PENDING: 'À valider', SUSPENDED: 'Suspendu' };
const COMPLAINT_NEXT = { OPEN: 'IN_PROGRESS', IN_PROGRESS: 'CLOSED' };
const COMPLAINT_LABELS = { OPEN: 'Ouverte', IN_PROGRESS: 'En cours', CLOSED: 'Clôturée' };
const PAYMENT_LABELS = {
  INITIATED: 'Initié',
  PENDING: 'En attente',
  SUCCEEDED: 'Réussi',
  FAILED: 'Échoué',
  EXPIRED: 'Expiré',
  REFUNDED: 'Remboursé',
  PARTIALLY_REFUNDED: 'Remboursé en partie',
};

function periodRange(period) {
  const now = new Date();
  const from = new Date(now);
  if (period === 'today') from.setHours(0, 0, 0, 0);
  if (period === 'week') from.setDate(now.getDate() - 7);
  if (period === 'month') from.setDate(1);
  if (period === 'month') from.setHours(0, 0, 0, 0);
  return { from: from.toISOString(), to: now.toISOString() };
}

const BADGE_TONES = {
  positive: 'success',
  warning: 'pending',
  danger: 'danger',
  neutral: 'neutral',
};

function StatusBadge({ children, kind = 'positive' }) {
  return <ToneBadge tone={BADGE_TONES[kind] ?? 'neutral'}>{children}</ToneBadge>;
}

function statusKind(status) {
  if (['ACTIVE', 'SUCCEEDED', 'DELIVERED', 'COLLECTED', 'CLOSED'].includes(status))
    return 'positive';
  if (['PENDING', 'OPEN', 'IN_PROGRESS', 'INITIATED'].includes(status)) return 'warning';
  if (['SUSPENDED', 'FAILED', 'REFUSED', 'PAYMENT_FAILED'].includes(status)) return 'danger';
  if (['CANCELLED', 'REFUNDED', 'PARTIALLY_REFUNDED', 'EXPIRED'].includes(status)) return 'neutral';
  return 'positive';
}

function ConfirmDialog({ title, description, onCancel, onConfirm, confirmLabel, busy, children }) {
  return (
    <Modal
      description={description}
      footer={
        <>
          <Button onClick={onCancel} variant="outline">
            Annuler
          </Button>
          <Button loading={busy} onClick={onConfirm} variant="danger">
            {confirmLabel}
          </Button>
        </>
      }
      onClose={onCancel}
      open
      title={title}
    >
      {children}
    </Modal>
  );
}

function Heading({ eyebrow, title, children, actions }) {
  return (
    <div className="admin-page-heading">
      <div>
        <p className="admin-eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        {children && <p>{children}</p>}
      </div>
      {actions}
    </div>
  );
}

function Dashboard({ stats, counts, period, setPeriod, onNavigate }) {
  const actionCards = [
    {
      label: 'Partenaires à valider',
      count: counts.pendingPartners,
      detail: 'Restaurateurs et livreurs',
      section: 'partners',
      icon: 'store',
      kind: 'warning',
    },
    {
      label: 'Courses sans livreur',
      count: counts.unassigned,
      detail: 'À attribuer manuellement',
      section: 'deliveries',
      icon: 'truck',
      kind: 'danger',
    },
    {
      label: 'Restaurants à valider',
      count: counts.pendingRestaurants,
      detail: 'Nouveaux établissements',
      section: 'partners',
      icon: 'receipt',
      kind: 'warning',
    },
  ];
  const byStatus = Object.entries(stats?.ordersByStatus ?? {});
  const max = Math.max(1, ...byStatus.map(([, value]) => value));

  return (
    <section aria-labelledby="admin-dashboard-title">
      <div className="admin-page-heading admin-page-heading--dashboard">
        <div>
          <p className="admin-eyebrow">Supervision de l’activité</p>
          <h1 id="admin-dashboard-title">Tableau de bord</h1>
        </div>
        <div aria-label="Période des indicateurs" className="admin-period-tabs">
          {[
            ['today', 'Aujourd’hui'],
            ['week', '7 jours'],
            ['month', 'Ce mois'],
          ].map(([value, label]) => (
            <button
              aria-pressed={period === value}
              key={value}
              onClick={() => setPeriod(value)}
              type="button"
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <h2 className="admin-subheading">À traiter maintenant</h2>
      <div className="admin-action-grid">
        {actionCards.map((card, index) => (
          <button
            className={`admin-action-card admin-action-card--${card.kind} lt-card lt-card--interactive ${staggerProps(index).className}${card.count > 0 ? ' has-items' : ''}`}
            key={card.label}
            onClick={() => onNavigate(card.section)}
            style={staggerProps(index).style}
            type="button"
          >
            <span className="admin-action-card__icon">
              <Icon name={card.icon} size={22} />
            </span>
            <span className="admin-action-card__body">
              <strong>{card.label}</strong>
              <small>{card.detail}</small>
            </span>
            <AnimatedNumber className="admin-action-card__count" value={card.count} />
          </button>
        ))}
      </div>
      {stats ? (
        <div className="admin-stat-grid">
          <StatCard
            icon="receipt"
            label="Commandes"
            staggerIndex={0}
            tone="green"
            value={stats.totalOrders}
          />
          <StatCard
            accent="orange"
            format={formatXaf}
            icon="wallet"
            label="Chiffre d’affaires net"
            staggerIndex={1}
            tone="orange"
            value={stats.revenue}
          />
          <StatCard
            format={formatXaf}
            icon="info"
            label="Remboursé"
            staggerIndex={2}
            tone="orange"
            value={stats.refundedAmount}
          />
          <StatCard
            icon="truck"
            label="Livreurs actifs"
            staggerIndex={3}
            tone="green"
            value={stats.activeCouriers}
          />
        </div>
      ) : (
        <SkeletonList count={4} grid label="Chargement des indicateurs…" />
      )}
      <Card aria-labelledby="admin-chart-title" as="section" className="admin-chart-panel" panel>
        <div className="admin-chart-panel__heading">
          <div>
            <h2 id="admin-chart-title">Commandes par statut</h2>
            <p>Sur la période choisie</p>
          </div>
        </div>
        {byStatus.length ? (
          <ol className="admin-bars">
            {byStatus.map(([status, value], index) => (
              <li key={status}>
                <span className="admin-bars__label">{ORDER_STATUS_LABELS[status] ?? status}</span>
                <span className="admin-bars__value">{value}</span>
                <span aria-hidden="true" className="admin-bars__track">
                  <span
                    className={`admin-bars__fill admin-bars__fill--${ORDER_STATUS_TONES[status] ?? 'neutral'}`}
                    style={{ '--lt-bar': value / max, '--lt-i': Math.min(index, 12) }}
                  />
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <EmptyState
            description="Changez de période pour voir l’activité."
            illustration="orders"
            title="Aucune commande sur la période"
          />
        )}
      </Card>
      {stats?.topRestaurants?.length > 0 && (
        <>
          <h2 className="admin-subheading">Meilleurs restaurants</h2>
          <div className="admin-order-list">
            {stats.topRestaurants.map((r, index) => (
              <article className="admin-order-row" key={r.restaurantId}>
                <span className="admin-rank">{index + 1}</span>
                <div className="admin-order-row__main">
                  <strong>{r.name}</strong>
                  <span>{r.orders} commande(s)</span>
                </div>
                <strong className="admin-order-row__amount">{formatXaf(r.revenue)}</strong>
              </article>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

export function AdminPage() {
  const routerNavigate = useNavigate();
  const toast = useToast();
  const { logout } = useAuth();
  const [section, setSection] = useState('dashboard');
  const [period, setPeriod] = useState('today');
  const [stats, setStats] = useState(null);
  const [counts, setCounts] = useState({
    pendingPartners: 0,
    unassigned: 0,
    pendingRestaurants: 0,
  });
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState(null);
  const [data, setData] = useState({});
  const [filters, setFilters] = useState({
    orderStatus: '',
    userStatus: 'PENDING',
    userRole: '',
    restaurantStatus: '',
  });
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [couriers, setCouriers] = useState([]);
  const [promoForm, setPromoForm] = useState({
    code: '',
    type: 'PERCENT',
    value: '10',
    usageLimit: '',
  });
  const [settings, setSettings] = useState(null);

  // Retours d'action en toasts (succes vert, erreur rouge).
  const show = (text) => toast.success(text);
  const fail = useCallback((error) => toast.error(error.message), [toast]);

  const loadCounts = useCallback(async () => {
    const [pendingUsers, unassigned, pendingRestaurants] = await Promise.all([
      api('/admin/users', { query: { status: 'PENDING', size: 1 } }),
      api('/admin/deliveries', { query: { unassigned: 'true', size: 1 } }),
      api('/admin/restaurants', { query: { status: 'PENDING', size: 1 } }),
    ]);
    setCounts({
      pendingPartners: pendingUsers.pagination?.total ?? 0,
      unassigned: unassigned.pagination?.total ?? 0,
      pendingRestaurants: pendingRestaurants.pagination?.total ?? 0,
    });
  }, []);

  const loadSection = useCallback(async () => {
    if (section === 'dashboard') {
      setStats(await api('/admin/stats', { query: periodRange(period) }));
      await loadCounts();
    }
    if (section === 'orders') {
      const orders = await api('/orders', {
        query: { size: 50, status: filters.orderStatus || undefined },
      });
      setData((d) => ({ ...d, orders: orders.items }));
    }
    if (section === 'partners') {
      const [users, restaurants] = await Promise.all([
        api('/admin/users', {
          query: {
            size: 50,
            status: filters.userStatus || undefined,
            role: filters.userRole || undefined,
          },
        }),
        api('/admin/restaurants', {
          query: { size: 50, status: filters.restaurantStatus || undefined },
        }),
      ]);
      setData((d) => ({ ...d, users: users.items, restaurants: restaurants.items }));
    }
    if (section === 'deliveries') {
      const [deliveries, courierList] = await Promise.all([
        api('/admin/deliveries', { query: { size: 50 } }),
        api('/admin/users', { query: { role: 'COURIER', status: 'ACTIVE', size: 100 } }),
      ]);
      setData((d) => ({ ...d, deliveries: deliveries.items }));
      setCouriers(courierList.items);
    }
    if (section === 'payments') {
      const [payments, dues] = await Promise.all([
        api('/payments', { query: { size: 50 } }),
        api('/payments/dues'),
      ]);
      setData((d) => ({ ...d, payments: payments.items, dues }));
    }
    if (section === 'claims') {
      const complaints = await api('/admin/complaints', { query: { size: 50 } });
      setData((d) => ({ ...d, complaints: complaints.items }));
    }
    if (section === 'promotions') {
      const [promos, currentSettings] = await Promise.all([
        api('/admin/promo-codes', { query: { size: 50 } }),
        api('/settings'),
      ]);
      setData((d) => ({ ...d, promos: promos.items }));
      setSettings(currentSettings);
    }
  }, [section, period, filters, loadCounts]);

  useEffect(() => {
    loadSection().catch(fail);
  }, [loadSection, fail]);

  useEffect(() => {
    loadCounts().catch(() => null);
  }, [loadCounts]);

  async function act(action, success) {
    setBusy(true);
    try {
      await action();
      show(success);
      await loadSection();
      await loadCounts();
    } catch (error) {
      fail(error);
    }
    setBusy(false);
    setDialog(null);
  }

  function navigate(sectionId) {
    setSection(sectionId);
    setSelectedOrder(null);
  }

  async function openOrder(order) {
    try {
      setSelectedOrder(await api(`/orders/${order.id}`));
    } catch (error) {
      fail(error);
    }
  }

  async function handleLogout() {
    await logout();
    routerNavigate('/connexion', { replace: true });
  }

  async function createPromo(event) {
    event.preventDefault();
    await act(
      () =>
        api('/admin/promo-codes', {
          method: 'POST',
          body: {
            code: promoForm.code,
            type: promoForm.type,
            value: Number(promoForm.value),
            ...(promoForm.usageLimit && { usageLimit: Number(promoForm.usageLimit) }),
          },
        }),
      `Code ${promoForm.code.toUpperCase()} créé.`,
    );
    setPromoForm({ code: '', type: 'PERCENT', value: '10', usageLimit: '' });
  }

  const sectionTitle = sections.find((item) => item.id === section)?.label ?? 'Tableau de bord';

  return (
    <main className="admin-app lt-app">
      <aside className="admin-sidebar">
        <a aria-label="LaTchopLaLa, accueil" className="admin-brand" href="/">
          <img alt="LaTchop Là Là" src="/latchoplala-logo.jpeg" />
        </a>
        <span className="admin-sidebar__label">Administration</span>
        <nav aria-label="Navigation administrateur" className="admin-nav">
          {sections.map((item) => (
            <button
              aria-current={section === item.id ? 'page' : undefined}
              className={section === item.id ? 'is-active' : ''}
              key={item.id}
              onClick={() => navigate(item.id)}
              type="button"
            >
              <Icon name={item.icon} size={19} />
              <span>{item.label}</span>
              {item.id === 'partners' && counts.pendingPartners + counts.pendingRestaurants > 0 && (
                <span
                  className="admin-nav__count motion-safe:animate-lt-bump"
                  key={counts.pendingPartners + counts.pendingRestaurants}
                >
                  {counts.pendingPartners + counts.pendingRestaurants}
                </span>
              )}
              {item.id === 'deliveries' && counts.unassigned > 0 && (
                <span
                  className="admin-nav__count motion-safe:animate-lt-bump"
                  key={counts.unassigned}
                >
                  {counts.unassigned}
                </span>
              )}
            </button>
          ))}
        </nav>
        <div className="admin-account">
          <span className="admin-avatar">AD</span>
          <span>
            <strong>Administrateur</strong>
            <small>LaTchopLaLa</small>
          </span>
        </div>
      </aside>

      <div className="admin-main">
        <header className="admin-topbar">
          <a aria-label="LaTchopLaLa, accueil" className="admin-brand admin-brand--mobile" href="/">
            <img alt="LaTchop Là Là" src="/latchoplala-logo.jpeg" />
          </a>
          <div>
            <span className="admin-topbar__eyebrow">Back-office</span>
            <strong>{sectionTitle}</strong>
          </div>
          <button
            aria-label="Se déconnecter"
            className="admin-logout"
            onClick={handleLogout}
            title="Se déconnecter"
            type="button"
          >
            <Icon name="logout" size={19} />
            <span>Déconnexion</span>
          </button>
        </header>
        <div className="admin-mobile-nav" aria-label="Navigation administrateur mobile">
          {sections.map((item) => (
            <button
              aria-current={section === item.id ? 'page' : undefined}
              className={section === item.id ? 'is-active' : ''}
              key={item.id}
              onClick={() => navigate(item.id)}
              type="button"
            >
              <Icon name={item.icon} size={18} />
              <span>{item.label}</span>
            </button>
          ))}
        </div>

        <PageTransition className="admin-content" key={section}>
          {section === 'dashboard' && (
            <Dashboard
              counts={counts}
              onNavigate={navigate}
              period={period}
              setPeriod={setPeriod}
              stats={stats}
            />
          )}

          {section === 'orders' && (
            <section>
              <Heading
                actions={
                  <Button
                    onClick={() => download('/admin/orders/export', 'commandes.xlsx').catch(fail)}
                    variant="outline"
                  >
                    Exporter (Excel)
                  </Button>
                }
                eyebrow="Supervision des commandes"
                title="Commandes"
              >
                Consultez toutes les commandes et leur état d’avancement.
              </Heading>
              <div className="admin-filter-row">
                <label className="admin-field admin-order-filter">
                  <span>Filtrer par statut</span>
                  <select
                    onChange={(event) =>
                      setFilters({ ...filters, orderStatus: event.target.value })
                    }
                    value={filters.orderStatus}
                  >
                    <option value="">Toutes les commandes</option>
                    {Object.entries(ORDER_STATUS_LABELS).map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <span className="admin-result-count">{data.orders?.length ?? 0} commande(s)</span>
              </div>
              {!data.orders && <SkeletonList count={3} label="Chargement des commandes…" />}
              <div className="admin-order-list">
                {data.orders?.map((order, index) => (
                  <Card
                    as="article"
                    className="admin-order-row"
                    key={order.id}
                    padded={false}
                    staggerIndex={index}
                  >
                    <div className="admin-order-row__main">
                      <strong>Commande n° {order.number}</strong>
                      <span>
                        {order.restaurant?.name} · {order.client?.name}
                      </span>
                      <small>{formatDateTime(order.createdAt)}</small>
                    </div>
                    <StatusBadge kind={statusKind(order.status)}>
                      {ORDER_STATUS_LABELS[order.status]}
                    </StatusBadge>
                    <strong className="admin-order-row__amount">{formatXaf(order.total)}</strong>
                    <Button onClick={() => openOrder(order)} variant="outline">
                      Voir le détail
                    </Button>
                  </Card>
                ))}
                {data.orders && !data.orders.length && (
                  <Card panel>
                    <EmptyState
                      description="Choisissez un autre statut pour élargir la recherche."
                      illustration="search"
                      title="Aucune commande pour ce filtre"
                    />
                  </Card>
                )}
              </div>
            </section>
          )}

          {section === 'partners' && (
            <section>
              <Heading eyebrow="Comptes et établissements" title="Validation des partenaires">
                Un restaurateur ou un livreur reste inactif tant que son compte n’est pas validé.
              </Heading>
              <div className="admin-filter-row">
                <label className="admin-field">
                  <span>Statut du compte</span>
                  <select
                    onChange={(event) => setFilters({ ...filters, userStatus: event.target.value })}
                    value={filters.userStatus}
                  >
                    <option value="">Tous</option>
                    {Object.entries(ACCOUNT_LABELS).map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="admin-field">
                  <span>Rôle</span>
                  <select
                    onChange={(event) => setFilters({ ...filters, userRole: event.target.value })}
                    value={filters.userRole}
                  >
                    <option value="">Tous</option>
                    {Object.entries(ROLE_LABELS).map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <h2 className="admin-subheading">Comptes ({data.users?.length ?? 0})</h2>
              {!data.users && <SkeletonList count={3} label="Chargement des comptes…" />}
              <div className="admin-order-list">
                {data.users?.map((account, index) => (
                  <Card
                    as="article"
                    className="admin-order-row"
                    key={account.id}
                    padded={false}
                    staggerIndex={index}
                  >
                    <div className="admin-order-row__main">
                      <strong>{account.name}</strong>
                      <span>
                        {ROLE_LABELS[account.role]} · {account.email} · {account.phone}
                      </span>
                      <small>
                        {account.zone ? `Zone : ${account.zone} · ` : ''}Inscrit le{' '}
                        {formatDateTime(account.createdAt)}
                      </small>
                    </div>
                    <StatusBadge kind={statusKind(account.status)}>
                      {ACCOUNT_LABELS[account.status]}
                    </StatusBadge>
                    {account.role !== 'ADMIN' && (
                      <div className="admin-partner-actions">
                        {account.status !== 'ACTIVE' && (
                          <Button
                            onClick={() =>
                              act(
                                () =>
                                  api(`/admin/users/${account.id}/validate`, { method: 'PATCH' }),
                                `${account.name} est validé.`,
                              )
                            }
                            variant="secondary"
                          >
                            {account.status === 'SUSPENDED' ? 'Réactiver' : 'Valider'}
                          </Button>
                        )}
                        {account.status === 'ACTIVE' && (
                          <Button
                            onClick={() => setDialog({ kind: 'suspendUser', account })}
                            variant="danger"
                          >
                            Suspendre
                          </Button>
                        )}
                        <Button
                          className="admin-danger-outline"
                          onClick={() => setDialog({ kind: 'deleteUser', account })}
                          variant="outline"
                        >
                          Supprimer
                        </Button>
                      </div>
                    )}
                  </Card>
                ))}
                {data.users && !data.users.length && (
                  <Card panel>
                    <EmptyState
                      description="Modifiez le statut ou le rôle pour voir d’autres comptes."
                      illustration="search"
                      title="Aucun compte pour ce filtre"
                    />
                  </Card>
                )}
              </div>

              <div className="admin-filter-row">
                <h2 className="admin-subheading">Restaurants ({data.restaurants?.length ?? 0})</h2>
                <label className="admin-field">
                  <span>Statut</span>
                  <select
                    onChange={(event) =>
                      setFilters({ ...filters, restaurantStatus: event.target.value })
                    }
                    value={filters.restaurantStatus}
                  >
                    <option value="">Tous</option>
                    {Object.entries(ACCOUNT_LABELS).map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {!data.restaurants && <SkeletonList count={3} label="Chargement des restaurants…" />}
              <div className="admin-order-list">
                {data.restaurants?.map((restaurant, index) => (
                  <Card
                    as="article"
                    className="admin-order-row"
                    key={restaurant.id}
                    padded={false}
                    staggerIndex={index}
                  >
                    <div className="admin-order-row__main">
                      <strong>{restaurant.name}</strong>
                      <span>
                        {restaurant.cuisine ?? 'Cuisine'} ·{' '}
                        {restaurant.deliveryZone ?? 'Zone non précisée'}
                      </span>
                      <small>
                        Gérant : {restaurant.owner?.name} ({restaurant.owner?.email})
                      </small>
                    </div>
                    <StatusBadge kind={statusKind(restaurant.status)}>
                      {ACCOUNT_LABELS[restaurant.status] ?? restaurant.status}
                    </StatusBadge>
                    <div className="admin-partner-actions">
                      {restaurant.status !== 'ACTIVE' && (
                        <Button
                          onClick={() =>
                            act(
                              () =>
                                api(`/admin/restaurants/${restaurant.id}/validate`, {
                                  method: 'PATCH',
                                }),
                              `${restaurant.name} est validé et visible des clients.`,
                            )
                          }
                          variant="secondary"
                        >
                          Valider
                        </Button>
                      )}
                      {restaurant.status === 'ACTIVE' && (
                        <Button
                          onClick={() =>
                            act(
                              () =>
                                api(`/admin/restaurants/${restaurant.id}/suspend`, {
                                  method: 'PATCH',
                                }),
                              `${restaurant.name} est suspendu.`,
                            )
                          }
                          variant="danger"
                        >
                          Suspendre
                        </Button>
                      )}
                    </div>
                  </Card>
                ))}
              </div>
            </section>
          )}

          {section === 'deliveries' && (
            <section>
              <Heading eyebrow="Courses" title="Livraisons">
                Si aucun livreur n’accepte une course, attribuez-la manuellement.
              </Heading>
              {!data.deliveries && <SkeletonList count={3} label="Chargement des livraisons…" />}
              <div className="admin-order-list">
                {data.deliveries?.map((delivery, index) => (
                  <Card
                    as="article"
                    className="admin-order-row"
                    key={delivery.id}
                    padded={false}
                    staggerIndex={index}
                  >
                    <div className="admin-order-row__main">
                      <strong>Commande n° {delivery.order?.number}</strong>
                      <span>
                        {delivery.order?.restaurant?.name} → {delivery.order?.deliveryAddress}
                      </span>
                      <small>
                        {delivery.courier ? `Livreur : ${delivery.courier.name}` : 'Aucun livreur'}{' '}
                        · Essais de code : {delivery.codeAttempts ?? 0}/5
                      </small>
                    </div>
                    <StatusBadge kind={delivery.status === 'AVAILABLE' ? 'warning' : 'positive'}>
                      {DELIVERY_STATUS_LABELS[delivery.status]}
                    </StatusBadge>
                    <div className="admin-partner-actions">
                      {delivery.status === 'AVAILABLE' && (
                        <select
                          aria-label="Attribuer à un livreur"
                          className="admin-assign-select"
                          defaultValue=""
                          onChange={(event) =>
                            event.target.value &&
                            act(
                              () =>
                                api(`/admin/deliveries/${delivery.id}/assign`, {
                                  method: 'POST',
                                  body: { courierId: event.target.value },
                                }),
                              'Course attribuée.',
                            )
                          }
                        >
                          <option value="">Attribuer à…</option>
                          {couriers.map((courier) => (
                            <option key={courier.id} value={courier.id}>
                              {courier.name} {courier.zone ? `(${courier.zone})` : ''}{' '}
                              {courier.isAvailable ? '· disponible' : ''}
                            </option>
                          ))}
                        </select>
                      )}
                      {delivery.status !== 'DELIVERED' && delivery.status !== 'AVAILABLE' && (
                        <Button
                          onClick={() =>
                            act(
                              () =>
                                api(`/admin/deliveries/${delivery.id}/reset-code`, {
                                  method: 'POST',
                                }),
                              'Nouveau code envoyé au client.',
                            )
                          }
                          variant="outline"
                        >
                          Réinitialiser le code
                        </Button>
                      )}
                    </div>
                  </Card>
                ))}
                {data.deliveries && !data.deliveries.length && (
                  <Card panel>
                    <EmptyState
                      description="Les courses des commandes acceptées apparaîtront ici."
                      illustration="deliveries"
                      title="Aucune livraison"
                    />
                  </Card>
                )}
              </div>
            </section>
          )}

          {section === 'payments' && (
            <section>
              <Heading
                actions={
                  <Button
                    onClick={() => download('/payments/export', 'paiements.xlsx').catch(fail)}
                    variant="outline"
                  >
                    Exporter (Excel)
                  </Button>
                }
                eyebrow="Transactions"
                title="Paiements"
              >
                Total dû aux restaurants : {formatXaf(data.dues?.totalDue)}
              </Heading>
              {!data.payments && <SkeletonList count={3} label="Chargement des paiements…" />}
              <div className="admin-order-list">
                {data.payments?.map((payment, index) => (
                  <Card
                    as="article"
                    className="admin-order-row"
                    key={payment.id}
                    padded={false}
                    staggerIndex={index}
                  >
                    <div className="admin-order-row__main">
                      <strong>
                        Commande n° {payment.order?.number} · {payment.order?.restaurant?.name}
                      </strong>
                      <span>
                        {payment.provider} · {payment.externalRef}
                      </span>
                      <small>
                        {formatDateTime(payment.createdAt)}
                        {payment.refundedAmount
                          ? ` · remboursé ${formatXaf(payment.refundedAmount)}`
                          : ''}
                      </small>
                    </div>
                    <StatusBadge kind={statusKind(payment.status)}>
                      {PAYMENT_LABELS[payment.status] ?? payment.status}
                    </StatusBadge>
                    <strong className="admin-order-row__amount">{formatXaf(payment.amount)}</strong>
                    {payment.status === 'SUCCEEDED' && payment.refundedAmount < payment.amount && (
                      <Button
                        onClick={() => setDialog({ kind: 'refund', payment })}
                        variant="outline"
                      >
                        Rembourser
                      </Button>
                    )}
                  </Card>
                ))}
                {data.payments && !data.payments.length && (
                  <Card panel>
                    <EmptyState
                      description="Les transactions des clients apparaîtront ici."
                      illustration="orders"
                      title="Aucun paiement"
                    />
                  </Card>
                )}
              </div>
            </section>
          )}

          {section === 'claims' && (
            <section>
              <Heading eyebrow="Service client" title="Réclamations" />
              {!data.complaints && <SkeletonList count={3} label="Chargement des réclamations…" />}
              <div className="admin-order-list">
                {data.complaints?.map((complaint, index) => (
                  <Card
                    as="article"
                    className="admin-order-row"
                    key={complaint.id}
                    padded={false}
                    staggerIndex={index}
                  >
                    <div className="admin-order-row__main">
                      <strong>Commande n° {complaint.order?.number ?? complaint.orderId}</strong>
                      <span>{complaint.message}</span>
                      <small>
                        {complaint.author?.name} · {formatDateTime(complaint.createdAt)}
                      </small>
                    </div>
                    <StatusBadge kind={statusKind(complaint.status)}>
                      {COMPLAINT_LABELS[complaint.status]}
                    </StatusBadge>
                    {COMPLAINT_NEXT[complaint.status] && (
                      <Button
                        onClick={() =>
                          act(
                            () =>
                              api(`/admin/complaints/${complaint.id}/status`, {
                                method: 'PATCH',
                                body: { status: COMPLAINT_NEXT[complaint.status] },
                              }),
                            'Réclamation mise à jour.',
                          )
                        }
                        variant="outline"
                      >
                        {complaint.status === 'OPEN' ? 'Prendre en charge' : 'Clôturer'}
                      </Button>
                    )}
                  </Card>
                ))}
                {data.complaints && !data.complaints.length && (
                  <Card panel>
                    <EmptyState
                      description="Les réclamations des clients apparaîtront ici."
                      illustration="generic"
                      title="Aucune réclamation"
                    />
                  </Card>
                )}
              </div>
            </section>
          )}

          {section === 'promotions' && (
            <section>
              <Heading eyebrow="Paramètres commerciaux" title="Promos et réglages" />
              {settings && (
                <label className="checkout-choice">
                  <input
                    checked={Boolean(settings.cashOnDelivery)}
                    onChange={(event) =>
                      act(
                        () =>
                          api('/admin/settings', {
                            method: 'PUT',
                            body: { cashOnDelivery: event.target.checked },
                          }),
                        'Réglage enregistré.',
                      )
                    }
                    type="checkbox"
                  />
                  Autoriser le paiement à la livraison (espèces)
                </label>
              )}
              <form className="admin-filter-row" onSubmit={createPromo}>
                <label className="admin-field">
                  <span>Code</span>
                  <input
                    maxLength={50}
                    onChange={(event) => setPromoForm({ ...promoForm, code: event.target.value })}
                    required
                    value={promoForm.code}
                  />
                </label>
                <label className="admin-field">
                  <span>Type</span>
                  <select
                    onChange={(event) => setPromoForm({ ...promoForm, type: event.target.value })}
                    value={promoForm.type}
                  >
                    <option value="PERCENT">Pourcentage</option>
                    <option value="FIXED">Montant fixe (FCFA)</option>
                  </select>
                </label>
                <label className="admin-field">
                  <span>Valeur</span>
                  <input
                    min="0"
                    onChange={(event) => setPromoForm({ ...promoForm, value: event.target.value })}
                    required
                    type="number"
                    value={promoForm.value}
                  />
                </label>
                <label className="admin-field">
                  <span>Utilisations max</span>
                  <input
                    min="1"
                    onChange={(event) =>
                      setPromoForm({ ...promoForm, usageLimit: event.target.value })
                    }
                    type="number"
                    value={promoForm.usageLimit}
                  />
                </label>
                <Button loading={busy} type="submit">
                  Créer le code
                </Button>
              </form>
              {!data.promos && <SkeletonList count={3} label="Chargement des codes promo…" />}
              <div className="admin-order-list">
                {data.promos?.map((promo, index) => (
                  <Card
                    as="article"
                    className="admin-order-row"
                    key={promo.id}
                    padded={false}
                    staggerIndex={index}
                  >
                    <div className="admin-order-row__main">
                      <strong>{promo.code}</strong>
                      <span>
                        {promo.type === 'PERCENT' ? `${promo.value} %` : formatXaf(promo.value)}
                      </span>
                      <small>
                        Utilisé {promo.usageCount ?? 0}
                        {promo.usageLimit ? ` / ${promo.usageLimit}` : ''} fois
                        {promo.endsAt ? ` · expire le ${formatDateTime(promo.endsAt)}` : ''}
                      </small>
                    </div>
                    <StatusBadge kind={promo.active ? 'positive' : 'danger'}>
                      {promo.active ? 'Actif' : 'Désactivé'}
                    </StatusBadge>
                    {promo.active && (
                      <Button
                        onClick={() =>
                          act(
                            () =>
                              api(`/admin/promo-codes/${promo.id}/deactivate`, { method: 'PATCH' }),
                            `${promo.code} désactivé.`,
                          )
                        }
                        variant="outline"
                      >
                        Désactiver
                      </Button>
                    )}
                  </Card>
                ))}
              </div>
            </section>
          )}
        </PageTransition>
      </div>

      {selectedOrder && (
        <Modal
          className="admin-order-detail"
          description="Détail de commande"
          footer={
            <>
              {selectedOrder.canCancel !== undefined &&
                ['PENDING_PAYMENT', 'PAID'].includes(selectedOrder.status) && (
                  <Button
                    loading={busy}
                    onClick={() =>
                      act(
                        () =>
                          api(`/orders/${selectedOrder.id}/cancel`, { method: 'POST', body: {} }),
                        'Commande annulée.',
                      ).then(() => setSelectedOrder(null))
                    }
                    variant="danger"
                  >
                    Annuler la commande
                  </Button>
                )}
              <Button onClick={() => setSelectedOrder(null)} variant="outline">
                Fermer
              </Button>
            </>
          }
          onClose={() => setSelectedOrder(null)}
          open
          title={`Commande n° ${selectedOrder.number}`}
        >
          <dl className="admin-detail-list">
            <div>
              <dt>Restaurant</dt>
              <dd>{selectedOrder.restaurant?.name}</dd>
            </div>
            <div>
              <dt>Client</dt>
              <dd>
                {selectedOrder.client?.name} · {selectedOrder.client?.phone}
              </dd>
            </div>
            <div>
              <dt>Statut</dt>
              <dd>
                <StatusBadge kind={statusKind(selectedOrder.status)}>
                  {ORDER_STATUS_LABELS[selectedOrder.status]}
                </StatusBadge>
              </dd>
            </div>
            <div>
              <dt>Livreur</dt>
              <dd>{selectedOrder.delivery?.courier?.name ?? 'Non attribué'}</dd>
            </div>
            <div>
              <dt>Adresse</dt>
              <dd>{selectedOrder.deliveryAddress ?? 'Retrait au restaurant'}</dd>
            </div>
            <div>
              <dt>Articles</dt>
              <dd>{selectedOrder.items.map((i) => `${i.quantity} × ${i.name}`).join(', ')}</dd>
            </div>
            <div>
              <dt>Historique</dt>
              <dd>
                <ol className="admin-history">
                  {selectedOrder.statusHistory?.map((h) => (
                    <li key={`${h.status}-${h.createdAt}`}>
                      <strong>{ORDER_STATUS_LABELS[h.status]}</strong>
                      <small>{formatDateTime(h.createdAt)}</small>
                    </li>
                  ))}
                </ol>
              </dd>
            </div>
            <div>
              <dt>Total</dt>
              <dd>{formatXaf(selectedOrder.total)}</dd>
            </div>
          </dl>
        </Modal>
      )}

      {dialog?.kind === 'suspendUser' && (
        <ConfirmDialog
          confirmLabel="Suspendre le compte"
          description={`${dialog.account.name} ne pourra plus se connecter tant que son compte est suspendu.`}
          onCancel={() => setDialog(null)}
          onConfirm={() =>
            act(
              () => api(`/admin/users/${dialog.account.id}/suspend`, { method: 'PATCH' }),
              `${dialog.account.name} est suspendu.`,
            )
          }
          busy={busy}
          title="Suspendre ce compte ?"
        />
      )}
      {dialog?.kind === 'deleteUser' && (
        <ConfirmDialog
          confirmLabel="Supprimer le compte"
          description={`${dialog.account.name} et son accès seront supprimés. Cette action est irréversible.`}
          onCancel={() => setDialog(null)}
          onConfirm={() =>
            act(
              () => api(`/admin/users/${dialog.account.id}`, { method: 'DELETE' }),
              `${dialog.account.name} a été supprimé.`,
            )
          }
          busy={busy}
          title="Supprimer ce compte ?"
        />
      )}
      {dialog?.kind === 'refund' && (
        <ConfirmDialog
          confirmLabel="Rembourser"
          description={`Remboursement total du reste dû (${formatXaf(dialog.payment.amount - (dialog.payment.refundedAmount ?? 0))}) via le prestataire.`}
          onCancel={() => setDialog(null)}
          onConfirm={() =>
            act(
              () =>
                api(`/admin/payments/${dialog.payment.id}/refund`, { method: 'POST', body: {} }),
              'Remboursement effectué.',
            )
          }
          busy={busy}
          title="Rembourser ce paiement ?"
        />
      )}
    </main>
  );
}
