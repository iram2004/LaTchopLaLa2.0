// Espace restaurateur (maquette « interfaces pro ») branche sur l'API :
// F-13 restaurant, F-14 menu, F-40 alerte (rafraichissement 5 s), F-41/F-42 statuts, F-54 statistiques.
import { DishImage } from '../../shared/components/DishImage.jsx';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Avatar } from '../../shared/components/Avatar.jsx';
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
import { STAGGER_LIMIT, staggerProps } from '../../shared/components/stagger.js';
import { useToast } from '../../shared/components/Toast.jsx';
import { api, formatDateTime, formatXaf } from '../../shared/api/client.js';
import { ORDER_STATUS_LABELS } from '../../shared/constants/orderStatus.js';
import { usePolling } from '../../shared/hooks/usePolling.js';
import { useAuth } from '../../app/providers.jsx';
import { formatOpeningHours } from '../../shared/utils/restaurants.js';
import './restaurateur.css';

const sections = [
  { id: 'orders', label: 'Commandes', icon: 'receipt' },
  { id: 'menu', label: 'Menu', icon: 'bowl' },
  { id: 'restaurant', label: 'Restaurant', icon: 'store' },
  { id: 'statistics', label: 'Statistiques', icon: 'chart' },
  { id: 'payments', label: 'Paiements', icon: 'wallet' },
];

const ACTIVE_STATUSES = 'PAID,ACCEPTED,PREPARING,READY';
const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
// Valeur du choix « Nouvelle catégorie » dans la modale de plat.
const NEW_CATEGORY = '__new__';

const BADGE_TONES = {
  positive: 'success',
  pending: 'pending',
  neutral: 'neutral',
  danger: 'danger',
};

function StatusBadge({ children, kind = 'positive' }) {
  return <ToneBadge tone={BADGE_TONES[kind] ?? 'neutral'}>{children}</ToneBadge>;
}

const PAYMENT_STATUS = {
  INITIATED: { label: 'Initié', kind: 'pending' },
  PENDING: { label: 'En attente', kind: 'pending' },
  SUCCEEDED: { label: 'Réussi', kind: 'positive' },
  FAILED: { label: 'Échoué', kind: 'danger' },
  EXPIRED: { label: 'Expiré', kind: 'neutral' },
  REFUNDED: { label: 'Remboursé', kind: 'neutral' },
  PARTIALLY_REFUNDED: { label: 'Remboursé en partie', kind: 'neutral' },
};

function checkPhoto(file) {
  if (!file) return '';
  if (!['image/jpeg', 'image/png'].includes(file.type)) return 'Choisissez une image JPEG ou PNG.';
  if (file.size > MAX_PHOTO_BYTES) return 'La photo doit peser 2 Mo maximum.';
  return '';
}

// URL d'apercu locale d'un fichier choisi (liberee quand le fichier change).
function usePreviewUrl(file) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!file) {
      setUrl('');
      return undefined;
    }
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  return url;
}

// Selecteur d'image avec apercu (JPEG ou PNG, 2 Mo maximum).
function PhotoPicker({ id, label, previewUrl, error, onChange, required = false }) {
  return (
    <div className="restaurant-field restaurant-field--full restaurant-photo-picker">
      <span>
        {label} {required && <strong aria-hidden="true">*</strong>}
      </span>
      <div className="restaurant-photo-picker__body">
        <div className="restaurant-photo-picker__preview">
          {previewUrl ? (
            <img alt="Aperçu de l’image choisie" src={previewUrl} />
          ) : (
            <Icon name="store" size={26} />
          )}
        </div>
        <div className="restaurant-photo-picker__control">
          <label className="button button--outline" htmlFor={id}>
            {previewUrl ? 'Changer l’image' : 'Choisir une image'}
          </label>
          <input
            accept="image/jpeg,image/png"
            aria-describedby={`${id}-hint`}
            className="sr-only"
            id={id}
            onChange={onChange}
            type="file"
          />
          <small id={`${id}-hint`}>JPEG ou PNG, 2 Mo maximum.</small>
          {error && (
            <small className="restaurant-field__error" role="alert">
              {error}
            </small>
          )}
        </div>
      </div>
    </div>
  );
}

// Modale de formulaire : fermeture par Echap, par le fond ou par « Annuler ».
function FormModal({ title, onClose, onSubmit, submitLabel, submitDisabled, saving, children }) {
  return (
    <Modal
      className="restaurant-modal"
      footer={
        <>
          <Button onClick={onClose} variant="outline">
            Annuler
          </Button>
          <Button disabled={submitDisabled} loading={saving} type="submit">
            {submitLabel}
          </Button>
        </>
      }
      onClose={onClose}
      onSubmit={onSubmit}
      open
      title={title}
    >
      {children}
    </Modal>
  );
}

function uploadPhoto(path, file) {
  const form = new FormData();
  form.append('photo', file);
  return api(path, { method: 'POST', body: form });
}

function OrderCard({ order, isNew, onStatus, onRefuse, busy, index }) {
  const next =
    order.status === 'ACCEPTED'
      ? { status: 'PREPARING', label: 'Démarrer la préparation' }
      : order.status === 'PREPARING'
        ? { status: 'READY', label: 'Marquer prête' }
        : order.status === 'READY' && order.mode === 'PICKUP'
          ? { status: 'COLLECTED', label: 'Remise au client' }
          : null;

  return (
    <Card
      as="article"
      className={`restaurant-order${isNew ? ' restaurant-order--new lt-alert-pulse' : ''}`}
      padded={false}
      staggerIndex={index}
    >
      {isNew && (
        <p aria-live="assertive" className="restaurant-order__alert">
          <Icon name="bolt" size={16} /> Nouvelle commande payée
        </p>
      )}
      <div className="restaurant-order__heading">
        <div>
          <h3>Commande n° {order.number}</h3>
          <span>
            Reçue le {formatDateTime(order.createdAt)} · {order.client?.name}
          </span>
        </div>
        <ToneBadge tone={ORDER_STATUS_TONES[order.status]}>
          {ORDER_STATUS_LABELS[order.status]}
        </ToneBadge>
      </div>
      <div className="restaurant-order__tags">
        <span>
          <Icon name={order.mode === 'PICKUP' ? 'store' : 'truck'} size={15} />
          {order.mode === 'PICKUP' ? 'Retrait' : 'Livraison'}
        </span>
        <StatusBadge kind={order.paymentMethod === 'ONLINE' ? 'positive' : 'pending'}>
          {order.paymentMethod === 'ONLINE' ? 'Payée en ligne' : 'Espèces à la livraison'}
        </StatusBadge>
      </div>
      <ul className="restaurant-order__items">
        {order.items.map((item, index) => (
          <li key={`${item.name}-${index}`}>
            {item.quantity} × {item.name}
            {Array.isArray(item.options) &&
              item.options.length > 0 &&
              ` · ${item.options.map((o) => o.name).join(', ')}`}
          </li>
        ))}
      </ul>
      {order.note && (
        <p className="restaurant-order__note">
          <strong>Note :</strong> {order.note}
        </p>
      )}
      {order.status === 'READY' && order.mode === 'DELIVERY' && (
        <p className="restaurant-order__hint">
          {order.delivery?.courierId
            ? 'Livreur attribué : remise au livreur.'
            : 'En attente d’un livreur.'}
        </p>
      )}
      <div className="restaurant-order__total">
        <span>Total</span>
        <strong>{formatXaf(order.total)}</strong>
      </div>
      {order.status === 'PAID' && (
        <div className="restaurant-order__actions">
          <Button
            className="restaurant-order__refuse"
            disabled={busy}
            onClick={() => onRefuse(order)}
            variant="outline"
          >
            Refuser
          </Button>
          <Button loading={busy} onClick={() => onStatus(order, 'ACCEPTED')} variant="secondary">
            <Icon name="check" size={17} /> Accepter
          </Button>
        </div>
      )}
      {next && (
        <Button
          className="restaurant-order__advance"
          loading={busy}
          onClick={() => onStatus(order, next.status)}
        >
          {next.label} <Icon name="arrowRight" size={17} />
        </Button>
      )}
    </Card>
  );
}

function ActionDialog({
  title,
  description,
  reason,
  setReason,
  onCancel,
  onConfirm,
  confirmLabel,
  requiresReason,
  saving,
}) {
  return (
    <Modal
      className="restaurant-modal"
      description={description}
      footer={
        <>
          <Button onClick={onCancel} variant="outline">
            Annuler
          </Button>
          <Button
            disabled={requiresReason && reason.trim().length < 3}
            loading={saving}
            onClick={onConfirm}
            variant="danger"
          >
            {confirmLabel}
          </Button>
        </>
      }
      onClose={onCancel}
      open
      title={title}
    >
      {requiresReason && (
        <label className="restaurant-field">
          <span>
            Motif du refus <strong aria-hidden="true">*</strong>
          </span>
          <textarea
            autoFocus
            maxLength={500}
            onChange={(event) => setReason(event.target.value)}
            required
            rows={3}
            value={reason}
          />
        </label>
      )}
    </Modal>
  );
}

const emptyRestaurantForm = {
  name: '',
  description: '',
  cuisine: '',
  deliveryZone: '',
  deliveryFee: '500',
  estimatedMins: '30',
  openingHours: '',
};

function toRestaurantForm(restaurant) {
  return {
    name: restaurant.name ?? '',
    description: restaurant.description ?? '',
    cuisine: restaurant.cuisine ?? '',
    deliveryZone: restaurant.deliveryZone ?? '',
    deliveryFee: String(restaurant.deliveryFee ?? 0),
    estimatedMins: String(restaurant.estimatedMins ?? 30),
    openingHours: formatOpeningHours(restaurant.openingHours),
  };
}

function restaurantPayload(form) {
  return {
    name: form.name.trim(),
    description: form.description.trim() || null,
    cuisine: form.cuisine.trim() || null,
    deliveryZone: form.deliveryZone.trim() || null,
    deliveryFee: Number(form.deliveryFee) || 0,
    estimatedMins: Number(form.estimatedMins) || 30,
    openingHours: form.openingHours.trim() ? { text: form.openingHours.trim() } : null,
  };
}

// Creation en multipart : champs texte + fichier « photo » (image obligatoire, F-13).
function restaurantFormData(form, photo) {
  const data = new FormData();
  Object.entries(restaurantPayload(form)).forEach(([key, value]) => {
    if (value === null || value === undefined) return;
    data.append(key, typeof value === 'object' ? JSON.stringify(value) : String(value));
  });
  data.append('photo', photo);
  return data;
}

function RestaurantForm({
  form,
  setForm,
  onSubmit,
  submitLabel,
  onPhoto,
  photoPreview,
  photoError,
  photoRequired,
  saving,
}) {
  const field = (key, label, props = {}) => (
    <label className={`restaurant-field${props.full ? ' restaurant-field--full' : ''}`}>
      <span>{label}</span>
      <input
        onChange={(event) => setForm((current) => ({ ...current, [key]: event.target.value }))}
        value={form[key]}
        {...props.input}
      />
    </label>
  );
  return (
    <form className="restaurant-panel restaurant-settings-form lt-card" onSubmit={onSubmit}>
      <div className="restaurant-form-grid">
        {field('name', 'Nom du restaurant', {
          input: { required: true, minLength: 2, maxLength: 120 },
        })}
        {field('cuisine', 'Type de cuisine', {
          input: { maxLength: 80, placeholder: 'Ex. Camerounaise' },
        })}
        {field('description', 'Description', { full: true, input: { maxLength: 2000 } })}
        {field('deliveryZone', 'Zone de livraison', { input: { maxLength: 120 } })}
        {field('deliveryFee', 'Frais de livraison (FCFA)', { input: { type: 'number', min: 0 } })}
        {field('estimatedMins', 'Délai estimé (minutes)', {
          input: { type: 'number', min: 1, max: 1440 },
        })}
        {field('openingHours', 'Horaires', {
          full: true,
          input: { placeholder: 'Tous les jours, 10 h – 22 h' },
        })}
        <PhotoPicker
          error={photoError}
          id="restaurant-photo"
          label="Image du restaurant"
          onChange={onPhoto}
          previewUrl={photoPreview}
          required={photoRequired}
        />
      </div>
      <Button loading={saving} type="submit">
        {submitLabel}
      </Button>
    </form>
  );
}

export function RestaurateurPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const { user, logout } = useAuth();
  const [section, setSection] = useState('orders');
  const [mobileOrderFilter, setMobileOrderFilter] = useState('PAID');
  const [restaurants, setRestaurants] = useState(null);
  const [restaurantId, setRestaurantId] = useState('');
  const [orders, setOrders] = useState([]);
  const [newIds, setNewIds] = useState(new Set());
  const [menu, setMenu] = useState(null);
  // Commande dont le statut est en cours d'envoi (spinner sur ses boutons).
  const [pendingOrderId, setPendingOrderId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [dialog, setDialog] = useState(null);
  const [reason, setReason] = useState('');
  const [dishForm, setDishForm] = useState(null);
  const [dishPhoto, setDishPhoto] = useState(null);
  const [photoError, setPhotoError] = useState('');
  const [restaurantForm, setRestaurantForm] = useState(emptyRestaurantForm);
  const [newRestaurantPhoto, setNewRestaurantPhoto] = useState(null);
  const [restaurantPhotoError, setRestaurantPhotoError] = useState('');
  const [categoryForm, setCategoryForm] = useState(null);
  const [stats, setStats] = useState(null);
  const [period, setPeriod] = useState({ from: '', to: '' });
  const [payments, setPayments] = useState(null);
  const seenPaid = useRef(null);

  const restaurant = restaurants?.find((r) => r.id === restaurantId) ?? null;
  const newRestaurantPreview = usePreviewUrl(newRestaurantPhoto);
  const dishPhotoPreview = usePreviewUrl(dishPhoto);

  // Retours d'action : toasts (succes vert, erreur rouge, information neutre).
  const showFeedback = (text, kind = 'success') =>
    kind === 'info' ? toast.info(text) : toast.success(text);
  const fail = useCallback((error) => toast.error(error.message), [toast]);
  // Soumissions de formulaire : bouton en chargement pendant l'envoi.
  const withSaving = (handler) => async (event) => {
    setSaving(true);
    try {
      await handler(event);
    } finally {
      setSaving(false);
    }
  };

  const loadRestaurants = useCallback(async () => {
    const list = await api('/restaurants/mine');
    setRestaurants(list);
    setRestaurantId((current) =>
      list.some((r) => r.id === current) ? current : (list[0]?.id ?? ''),
    );
    return list;
  }, []);

  useEffect(() => {
    loadRestaurants().catch(fail);
  }, [loadRestaurants, fail]);

  useEffect(() => {
    if (restaurant) setRestaurantForm(toRestaurantForm(restaurant));
    seenPaid.current = null;
  }, [restaurantId]); // eslint-disable-line react-hooks/exhaustive-deps

  // F-40 : les nouvelles commandes payees sont detectees a chaque rafraichissement (5 s).
  const loadOrders = useCallback(async () => {
    if (!restaurantId) return;
    const data = await api('/orders', {
      query: { restaurantId, status: ACTIVE_STATUSES, size: 100 },
    });
    const paidIds = data.items.filter((o) => o.status === 'PAID').map((o) => o.id);
    if (seenPaid.current) {
      const fresh = paidIds.filter((id) => !seenPaid.current.has(id));
      if (fresh.length) {
        setNewIds((current) => new Set([...current, ...fresh]));
        toast.info(
          `${fresh.length} nouvelle${fresh.length > 1 ? 's' : ''} commande${fresh.length > 1 ? 's' : ''} payée${fresh.length > 1 ? 's' : ''}.`,
        );
      }
    }
    seenPaid.current = new Set(paidIds);
    setOrders(data.items);
  }, [restaurantId, toast]);

  usePolling(() => loadOrders().catch(() => null), 5000, Boolean(restaurantId));

  const loadMenu = useCallback(async () => {
    if (!restaurantId) return;
    setMenu(await api(`/restaurants/${restaurantId}/menu`));
  }, [restaurantId]);

  useEffect(() => {
    if (section === 'menu') loadMenu().catch(fail);
    if (section === 'statistics' && restaurantId) {
      api(`/restaurants/${restaurantId}/stats`, {
        query: {
          from: period.from ? new Date(period.from).toISOString() : undefined,
          to: period.to ? new Date(`${period.to}T23:59:59`).toISOString() : undefined,
        },
      })
        .then(setStats)
        .catch(fail);
    }
    if (section === 'payments' && restaurantId) {
      Promise.all([
        api('/payments', { query: { restaurantId, size: 50 } }),
        api('/payments/dues', { query: { restaurantId } }),
      ])
        .then(([list, dues]) => setPayments({ list: list.items, dues }))
        .catch(fail);
    }
  }, [section, restaurantId, period, loadMenu, fail]);

  async function changeStatus(order, status, refusalReason) {
    setPendingOrderId(order.id);
    try {
      await api(`/orders/${order.id}/status`, {
        method: 'PATCH',
        body: { status, ...(refusalReason && { reason: refusalReason }) },
      });
      setNewIds((current) => {
        const next = new Set(current);
        next.delete(order.id);
        return next;
      });
      showFeedback(
        status === 'REFUSED'
          ? `Commande n° ${order.number} refusée. Le client est informé et le remboursement est déclenché.`
          : `Commande n° ${order.number} : ${ORDER_STATUS_LABELS[status].toLowerCase()}.`,
        status === 'REFUSED' ? 'info' : 'success',
      );
      await loadOrders();
    } catch (error) {
      fail(error);
    } finally {
      setPendingOrderId(null);
    }
  }

  async function toggleOpen() {
    try {
      await api(`/restaurants/${restaurantId}`, {
        method: 'PATCH',
        body: { isOpen: !restaurant.isOpen },
      });
      await loadRestaurants();
      showFeedback(
        restaurant.isOpen
          ? 'Le restaurant est fermé aux nouvelles commandes.'
          : 'Le restaurant est ouvert.',
      );
    } catch (error) {
      fail(error);
    }
  }

  async function saveRestaurant(event) {
    event.preventDefault();
    try {
      if (restaurant) {
        await api(`/restaurants/${restaurantId}`, {
          method: 'PATCH',
          body: restaurantPayload(restaurantForm),
        });
        showFeedback('Les informations du restaurant ont été enregistrées.');
      } else {
        if (!newRestaurantPhoto) {
          setRestaurantPhotoError('L’image du restaurant est obligatoire.');
          return;
        }
        const created = await api('/restaurants', {
          method: 'POST',
          body: restaurantFormData(restaurantForm, newRestaurantPhoto),
        });
        setNewRestaurantPhoto(null);
        setRestaurantId(created.id);
        showFeedback(
          'Restaurant créé : ajoutez au moins un plat disponible pour le publier automatiquement.',
        );
      }
      await loadRestaurants();
    } catch (error) {
      fail(error);
    }
  }

  // Creation : l'image est gardee en memoire (apercu) et envoyee avec le formulaire.
  function selectNewRestaurantPhoto(event) {
    const file = event.target.files?.[0] ?? null;
    const error = checkPhoto(file);
    setRestaurantPhotoError(error);
    if (error) event.target.value = '';
    else if (file) setNewRestaurantPhoto(file);
  }

  async function changeRestaurantPhoto(event) {
    const file = event.target.files?.[0];
    const error = checkPhoto(file);
    setRestaurantPhotoError(error);
    if (error) {
      event.target.value = '';
      return undefined;
    }
    try {
      await uploadPhoto(`/restaurants/${restaurantId}/photo`, file);
      await loadRestaurants();
      showFeedback('Photo du restaurant mise à jour.');
    } catch (err) {
      fail(err);
    }
    return undefined;
  }

  function createCategory(name) {
    return api(`/restaurants/${restaurantId}/categories`, {
      method: 'POST',
      body: { name, position: menu?.categories.length ?? 0 },
    });
  }

  async function saveCategory(event) {
    event.preventDefault();
    const name = categoryForm.name.trim();
    if (!name) return;
    try {
      await createCategory(name);
      setCategoryForm(null);
      await loadMenu();
      showFeedback(`Catégorie « ${name} » ajoutée.`);
    } catch (error) {
      fail(error);
    }
  }

  function startDishForm(dish = null, categoryId = '') {
    setDishForm(
      dish
        ? {
            id: dish.id,
            categoryId,
            name: dish.name,
            description: dish.description ?? '',
            price: String(dish.price),
            available: dish.available,
            photo: dish.photo ?? '',
            newCategory: '',
          }
        : {
            id: null,
            // Menu vide : la modale propose directement de creer la categorie.
            categoryId: categoryId || menu?.categories[0]?.id || NEW_CATEGORY,
            name: '',
            description: '',
            price: '',
            available: true,
            photo: '',
            newCategory: '',
          },
    );
    setDishPhoto(null);
    setPhotoError('');
  }

  async function saveDish(event) {
    event.preventDefault();
    const body = {
      categoryId: dishForm.categoryId,
      name: dishForm.name.trim(),
      description: dishForm.description.trim() || null,
      price: Number(dishForm.price),
      available: dishForm.available,
    };
    try {
      if (dishForm.categoryId === NEW_CATEGORY) {
        const category = await createCategory(dishForm.newCategory.trim());
        body.categoryId = category.id;
        // En cas d'echec du plat, la categorie creee reste selectionnee (pas de doublon).
        setDishForm((current) => current && { ...current, categoryId: category.id });
        await loadMenu();
      }
      const saved = dishForm.id
        ? await api(`/dishes/${dishForm.id}`, { method: 'PATCH', body })
        : await api(`/restaurants/${restaurantId}/dishes`, { method: 'POST', body });
      if (dishPhoto) await uploadPhoto(`/dishes/${saved.id ?? dishForm.id}/photo`, dishPhoto);
      showFeedback(`Le plat « ${body.name} » a été enregistré.`);
      setDishForm(null);
      await loadMenu();
      await loadRestaurants();
    } catch (error) {
      fail(error);
    }
  }

  async function patchDish(dish, body, message) {
    try {
      await api(`/dishes/${dish.id}`, { method: 'PATCH', body });
      await loadMenu();
      await loadRestaurants();
      showFeedback(message);
    } catch (error) {
      fail(error);
    }
  }

  async function confirmDialog() {
    setSaving(true);
    try {
      if (dialog.kind === 'refuse') await changeStatus(dialog.order, 'REFUSED', reason.trim());
      if (dialog.kind === 'deleteDish') {
        await api(`/dishes/${dialog.dish.id}`, { method: 'DELETE' });
        await loadMenu();
        await loadRestaurants();
        showFeedback(`Le plat « ${dialog.dish.name} » a été supprimé.`);
      }
      if (dialog.kind === 'deleteCategory') {
        await api(`/categories/${dialog.category.id}`, { method: 'DELETE' });
        await loadMenu();
        await loadRestaurants();
        showFeedback(`La catégorie « ${dialog.category.name} » a été supprimée.`);
      }
    } catch (error) {
      fail(error);
    }
    setSaving(false);
    setDialog(null);
    setReason('');
  }

  async function handleLogout() {
    await logout();
    navigate('/connexion', { replace: true });
  }

  const orderColumns = [
    { id: 'PAID', title: 'À accepter', items: orders.filter((o) => o.status === 'PAID') },
    {
      id: 'PREPARING',
      title: 'En préparation',
      items: orders.filter((o) => ['ACCEPTED', 'PREPARING'].includes(o.status)),
    },
    { id: 'READY', title: 'Prêtes', items: orders.filter((o) => o.status === 'READY') },
  ];
  const paidCount = orderColumns[0].items.length;

  if (restaurants === null) {
    return (
      <main className="lt-app restaurant-loading">
        <SkeletonList count={3} grid label="Chargement de votre espace…" media={false} />
      </main>
    );
  }

  const topDishMax = Math.max(1, ...(stats?.topDishes ?? []).map((dish) => dish.quantity));

  return (
    <main className="restaurant-app lt-app">
      <aside className="restaurant-sidebar">
        <a aria-label="LaTchopLaLa, accueil" className="restaurant-brand" href="/">
          <img alt="LaTchop Là Là" src="/latchoplala-logo.jpeg" />
        </a>
        <div className="restaurant-sidebar__identity">
          <Avatar name={restaurant?.name ?? user?.name ?? '?'} size={42} />
          <span>
            <strong>{restaurant?.name ?? 'Nouveau restaurant'}</strong>
            <small>{restaurant?.deliveryZone ?? user?.email}</small>
          </span>
        </div>
        {restaurants.length > 1 && (
          <label className="restaurant-field">
            <span>Restaurant géré</span>
            <select onChange={(event) => setRestaurantId(event.target.value)} value={restaurantId}>
              {restaurants.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <nav aria-label="Navigation restaurateur" className="restaurant-nav">
          {sections.map((item) => (
            <button
              aria-current={section === item.id ? 'page' : undefined}
              className={section === item.id ? 'is-active' : ''}
              key={item.id}
              onClick={() => setSection(item.id)}
              type="button"
            >
              <Icon name={item.icon} size={19} />
              <span>{item.label}</span>
              {item.id === 'orders' && paidCount > 0 && (
                <span className="restaurant-nav__count motion-safe:animate-lt-bump" key={paidCount}>
                  {paidCount}
                </span>
              )}
            </button>
          ))}
        </nav>
        <Button
          onClick={() => {
            setRestaurantId('');
            setRestaurantForm(emptyRestaurantForm);
            setNewRestaurantPhoto(null);
            setRestaurantPhotoError('');
            setSection('restaurant');
          }}
          variant="outline"
        >
          Ajouter un restaurant
        </Button>
      </aside>

      <div className="restaurant-main">
        <header className="restaurant-topbar">
          <a
            aria-label="LaTchopLaLa, accueil"
            className="restaurant-brand restaurant-brand--mobile"
            href="/"
          >
            <img alt="LaTchop Là Là" src="/latchoplala-logo.jpeg" />
          </a>
          <div className="restaurant-topbar__heading">
            <strong>{restaurant?.name ?? 'Votre restaurant'}</strong>
            <span>
              {restaurant?.status === 'PENDING'
                ? 'Non publié : ajoutez au moins un plat disponible (compte validé requis)'
                : restaurant?.status === 'SUSPENDED'
                  ? 'Restaurant suspendu'
                  : 'Votre espace restaurateur'}
            </span>
          </div>
          {restaurant && (
            <button
              aria-pressed={restaurant.isOpen}
              className={`restaurant-open-toggle${restaurant.isOpen ? ' is-open' : ''}`}
              onClick={toggleOpen}
              type="button"
            >
              <span aria-hidden="true" className="restaurant-open-toggle__dot" /> Restaurant{' '}
              {restaurant.isOpen ? 'ouvert' : 'fermé'}
            </button>
          )}
          <button
            aria-label="Se déconnecter"
            className="restaurant-logout"
            onClick={handleLogout}
            title="Se déconnecter"
            type="button"
          >
            <Icon name="logout" size={19} />
            <span>Déconnexion</span>
          </button>
        </header>

        <div className="restaurant-mobile-nav" aria-label="Navigation restaurateur mobile">
          {sections.map((item) => (
            <button
              aria-current={section === item.id ? 'page' : undefined}
              className={section === item.id ? 'is-active' : ''}
              key={item.id}
              onClick={() => setSection(item.id)}
              type="button"
            >
              <Icon name={item.icon} size={18} />
              <span>{item.label}</span>
            </button>
          ))}
        </div>

        <PageTransition className="restaurant-content" key={`${section}-${restaurantId}`}>
          {!restaurant && section !== 'restaurant' && (
            <Card panel>
              <EmptyState
                action={
                  <Button onClick={() => setSection('restaurant')}>Créer mon restaurant</Button>
                }
                description="Créez votre restaurant : il est publié automatiquement dès qu’un plat est disponible."
                illustration="menu"
                title="Aucun restaurant pour le moment"
              />
            </Card>
          )}

          {restaurant && section === 'orders' && (
            <section aria-labelledby="restaurant-orders-title">
              <div className="restaurant-page-heading">
                <div>
                  <p className="restaurant-eyebrow">
                    Actualisation automatique toutes les 5 secondes
                  </p>
                  <h1 id="restaurant-orders-title">Commandes en direct</h1>
                  <p>Seules les commandes payées apparaissent ici pour traitement.</p>
                </div>
                <StatusBadge kind={restaurant.isOpen ? 'positive' : 'neutral'}>
                  {restaurant.isOpen ? 'Restaurant ouvert' : 'Restaurant fermé'}
                </StatusBadge>
              </div>
              <div aria-label="Filtrer les commandes par étape" className="restaurant-order-tabs">
                {orderColumns.map((column) => (
                  <button
                    aria-pressed={mobileOrderFilter === column.id}
                    key={column.id}
                    onClick={() => setMobileOrderFilter(column.id)}
                    type="button"
                  >
                    {column.title}
                    <span>{column.items.length}</span>
                  </button>
                ))}
              </div>
              <div className="restaurant-order-board">
                {orderColumns.map((column) => (
                  <section
                    aria-labelledby={`orders-${column.id}`}
                    className={`restaurant-order-column${mobileOrderFilter === column.id ? ' is-mobile-active' : ''}`}
                    key={column.id}
                  >
                    <div className="restaurant-order-column__heading">
                      <h2 id={`orders-${column.id}`}>{column.title}</h2>
                      <span>{column.items.length}</span>
                    </div>
                    {column.items.length ? (
                      column.items.map((order, index) => (
                        <OrderCard
                          busy={pendingOrderId === order.id}
                          index={index}
                          isNew={newIds.has(order.id)}
                          key={order.id}
                          onRefuse={(item) => {
                            setReason('');
                            setDialog({ kind: 'refuse', order: item });
                          }}
                          onStatus={changeStatus}
                          order={order}
                        />
                      ))
                    ) : (
                      <p className="restaurant-column-empty">
                        <Icon name="receipt" size={20} />
                        Aucune commande
                      </p>
                    )}
                  </section>
                ))}
              </div>
            </section>
          )}

          {restaurant && section === 'menu' && (
            <section aria-labelledby="restaurant-menu-title">
              <div className="restaurant-page-heading">
                <div>
                  <p className="restaurant-eyebrow">Catalogue du restaurant</p>
                  <h1 id="restaurant-menu-title">Menu</h1>
                  <p>Gérez vos catégories, vos plats et leur disponibilité.</p>
                </div>
                <div className="restaurant-order__actions">
                  <Button onClick={() => setCategoryForm({ name: '' })} variant="outline">
                    <Icon name="plus" size={17} /> Créer une catégorie
                  </Button>
                  <Button disabled={!menu} onClick={() => startDishForm()}>
                    <Icon name="plus" size={17} /> Ajouter un plat
                  </Button>
                </div>
              </div>
              {!menu && <SkeletonList count={4} label="Chargement du menu…" />}
              {menu?.categories.map((category, categoryIndex) => (
                <section
                  aria-labelledby={`category-${category.id}`}
                  className={`restaurant-menu-category ${staggerProps(categoryIndex).className}`}
                  key={category.id}
                  style={staggerProps(categoryIndex).style}
                >
                  <h2 id={`category-${category.id}`}>
                    {category.name}{' '}
                    <button
                      className="restaurant-text-action"
                      onClick={() => startDishForm(null, category.id)}
                      type="button"
                    >
                      <Icon name="plus" size={15} /> Plat
                    </button>
                    <button
                      className="restaurant-text-action restaurant-text-action--danger"
                      onClick={() => setDialog({ kind: 'deleteCategory', category })}
                      type="button"
                    >
                      Supprimer
                    </button>
                  </h2>
                  <div className="restaurant-menu-list">
                    {category.dishes.map((dish) => (
                      <article
                        className={`restaurant-dish${dish.hidden ? ' is-hidden' : ''}`}
                        key={dish.id}
                      >
                        <div className="restaurant-dish__info">
                          {dish.photo ? (
                            <DishImage className="restaurant-dish__photo" src={dish.photo} />
                          ) : (
                            <span aria-hidden="true" className="restaurant-dish__icon">
                              <Icon name="bowl" size={20} />
                            </span>
                          )}
                          <div>
                            <h3>{dish.name}</h3>
                            <strong>{formatXaf(dish.price)}</strong>
                          </div>
                        </div>
                        <StatusBadge
                          kind={dish.hidden ? 'neutral' : dish.available ? 'positive' : 'danger'}
                        >
                          {dish.hidden ? 'Masqué' : dish.available ? 'Disponible' : 'Indisponible'}
                        </StatusBadge>
                        <div className="restaurant-dish__actions">
                          <button
                            className="restaurant-text-action"
                            onClick={() =>
                              patchDish(
                                dish,
                                { available: !dish.available },
                                dish.available
                                  ? `${dish.name} est indisponible.`
                                  : `${dish.name} est disponible.`,
                              )
                            }
                            type="button"
                          >
                            {dish.available ? 'Indisponible' : 'Disponible'}
                          </button>
                          <button
                            aria-label={`${dish.hidden ? 'Afficher' : 'Masquer'} ${dish.name}`}
                            className="restaurant-text-action"
                            onClick={() =>
                              patchDish(
                                dish,
                                { hidden: !dish.hidden },
                                dish.hidden
                                  ? `${dish.name} est de nouveau visible.`
                                  : `${dish.name} est masqué du catalogue.`,
                              )
                            }
                            type="button"
                          >
                            {dish.hidden ? 'Afficher' : 'Masquer'}
                          </button>
                          <button
                            aria-label={`Modifier ${dish.name}`}
                            className="restaurant-text-action"
                            onClick={() => startDishForm(dish, category.id)}
                            type="button"
                          >
                            Modifier
                          </button>
                          <button
                            aria-label={`Supprimer ${dish.name}`}
                            className="restaurant-text-action restaurant-text-action--danger"
                            onClick={() => setDialog({ kind: 'deleteDish', dish })}
                            type="button"
                          >
                            Supprimer
                          </button>
                        </div>
                      </article>
                    ))}
                    {!category.dishes.length && (
                      <p className="restaurant-column-empty">Aucun plat dans cette catégorie.</p>
                    )}
                  </div>
                </section>
              ))}
              {menu && !menu.categories.length && (
                <Card panel>
                  <EmptyState
                    action={
                      <Button onClick={() => startDishForm()}>
                        <Icon name="plus" size={17} /> Créer mon catalogue
                      </Button>
                    }
                    description="Créez une catégorie (ex. Plats, Boissons), puis votre premier plat."
                    illustration="menu"
                    title="Votre menu est vide"
                  />
                </Card>
              )}
            </section>
          )}

          {section === 'restaurant' && (
            <section aria-labelledby="restaurant-settings-title">
              <div className="restaurant-page-heading">
                <div>
                  <p className="restaurant-eyebrow">Informations visibles par les clients</p>
                  <h1 id="restaurant-settings-title">
                    {restaurant ? 'Restaurant' : 'Créer un restaurant'}
                  </h1>
                </div>
              </div>
              <RestaurantForm
                form={restaurantForm}
                onPhoto={restaurant ? changeRestaurantPhoto : selectNewRestaurantPhoto}
                onSubmit={withSaving(saveRestaurant)}
                photoError={restaurantPhotoError}
                photoPreview={restaurant ? restaurant.photo : newRestaurantPreview}
                photoRequired={!restaurant}
                saving={saving}
                setForm={setRestaurantForm}
                submitLabel={restaurant ? 'Enregistrer les modifications' : 'Créer le restaurant'}
              />
            </section>
          )}

          {restaurant && section === 'statistics' && (
            <section aria-labelledby="restaurant-statistics-title">
              <div className="restaurant-page-heading">
                <div>
                  <p className="restaurant-eyebrow">Activité de votre établissement</p>
                  <h1 id="restaurant-statistics-title">Statistiques</h1>
                </div>
                <div className="restaurant-order__actions">
                  <label className="restaurant-field">
                    <span>Du</span>
                    <input
                      onChange={(event) => setPeriod({ ...period, from: event.target.value })}
                      type="date"
                      value={period.from}
                    />
                  </label>
                  <label className="restaurant-field">
                    <span>Au</span>
                    <input
                      onChange={(event) => setPeriod({ ...period, to: event.target.value })}
                      type="date"
                      value={period.to}
                    />
                  </label>
                </div>
              </div>
              {stats ? (
                <>
                  <div className="restaurant-stat-grid">
                    <StatCard
                      icon="receipt"
                      label="Commandes"
                      staggerIndex={0}
                      tone="green"
                      value={stats.totalOrders}
                    />
                    <StatCard
                      icon="check"
                      label="Commandes payées"
                      staggerIndex={1}
                      tone="green"
                      value={stats.paidOrders}
                    />
                    <StatCard
                      accent="orange"
                      format={formatXaf}
                      icon="wallet"
                      label="Chiffre d’affaires"
                      staggerIndex={2}
                      tone="orange"
                      value={stats.revenue}
                    />
                    <StatCard
                      format={formatXaf}
                      icon="cart"
                      label="Panier moyen"
                      staggerIndex={3}
                      tone="orange"
                      value={stats.averageBasket}
                    />
                  </div>
                  <Card className="restaurant-top-dishes" panel>
                    <h2>Plats les plus vendus</h2>
                    {stats.topDishes.length ? (
                      <ol>
                        {stats.topDishes.map((dish, index) => (
                          <li key={dish.dishId ?? dish.name}>
                            <span className="restaurant-top-dishes__rank">{index + 1}</span>
                            <span className="restaurant-top-dishes__name">{dish.name}</span>
                            <span className="restaurant-top-dishes__qty">
                              {dish.quantity} vendu{dish.quantity > 1 ? 's' : ''}
                            </span>
                            <span aria-hidden="true" className="restaurant-top-dishes__bar">
                              <span
                                style={{
                                  '--lt-bar': dish.quantity / topDishMax,
                                  '--lt-i': Math.min(index, STAGGER_LIMIT),
                                }}
                              />
                            </span>
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <EmptyState
                        description="Les plats vendus sur la période apparaîtront ici."
                        illustration="orders"
                        title="Aucune vente sur la période"
                      />
                    )}
                  </Card>
                </>
              ) : (
                <SkeletonList count={4} grid label="Chargement des statistiques…" media={false} />
              )}
            </section>
          )}

          {restaurant && section === 'payments' && (
            <section aria-labelledby="restaurant-payments-title">
              <div className="restaurant-page-heading">
                <div>
                  <p className="restaurant-eyebrow">Suivi financier</p>
                  <h1 id="restaurant-payments-title">Paiements</h1>
                  <p>Sommes dues : sous-total des commandes livrées, moins les remises.</p>
                </div>
              </div>
              {payments && (
                <div className="restaurant-stat-grid restaurant-stat-grid--single">
                  <StatCard
                    accent="green"
                    format={formatXaf}
                    hint="Commandes livrées, remises déduites"
                    icon="wallet"
                    label="Montant dû"
                    value={payments.dues.totalDue}
                  />
                </div>
              )}
              {payments ? (
                <div className="admin-order-list restaurant-payment-list">
                  {payments.list.map((payment, index) => (
                    <Card
                      as="article"
                      className="admin-order-row"
                      key={payment.id}
                      padded={false}
                      staggerIndex={index}
                    >
                      <div className="admin-order-row__main">
                        <strong>Commande n° {payment.order?.number}</strong>
                        <span>
                          {payment.provider} · {payment.externalRef}
                        </span>
                        <small>{formatDateTime(payment.createdAt)}</small>
                      </div>
                      <StatusBadge kind={PAYMENT_STATUS[payment.status]?.kind ?? 'neutral'}>
                        {PAYMENT_STATUS[payment.status]?.label ?? payment.status}
                      </StatusBadge>
                      <strong className="admin-order-row__amount">
                        {formatXaf(payment.amount)}
                      </strong>
                    </Card>
                  ))}
                  {!payments.list.length && (
                    <Card panel>
                      <EmptyState
                        description="Les paiements de vos commandes apparaîtront ici."
                        illustration="orders"
                        title="Aucun paiement"
                      />
                    </Card>
                  )}
                </div>
              ) : (
                <SkeletonList count={3} label="Chargement des paiements…" media={false} />
              )}
            </section>
          )}
        </PageTransition>
      </div>

      {categoryForm && (
        <FormModal
          onClose={() => setCategoryForm(null)}
          onSubmit={withSaving(saveCategory)}
          saving={saving}
          submitDisabled={!categoryForm.name.trim()}
          submitLabel="Créer la catégorie"
          title="Créer une catégorie"
        >
          <p>Les plats de votre carte sont regroupés par catégorie (ex. Plats, Boissons).</p>
          <label className="restaurant-field">
            <span>Nom de la catégorie</span>
            <input
              autoFocus
              maxLength={80}
              onChange={(event) => setCategoryForm({ name: event.target.value })}
              placeholder="Ex. Plats traditionnels"
              required
              value={categoryForm.name}
            />
          </label>
        </FormModal>
      )}

      {dishForm && (
        <FormModal
          onClose={() => setDishForm(null)}
          onSubmit={withSaving(saveDish)}
          saving={saving}
          submitDisabled={Boolean(photoError)}
          submitLabel="Enregistrer le plat"
          title={dishForm.id ? 'Modifier le plat' : 'Ajouter un plat'}
        >
          <label className="restaurant-field">
            <span>Nom du plat</span>
            <input
              autoFocus
              maxLength={120}
              onChange={(event) => setDishForm({ ...dishForm, name: event.target.value })}
              required
              value={dishForm.name}
            />
          </label>
          <label className="restaurant-field">
            <span>Catégorie</span>
            <select
              onChange={(event) => setDishForm({ ...dishForm, categoryId: event.target.value })}
              required
              value={dishForm.categoryId}
            >
              {menu?.categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
              <option value={NEW_CATEGORY}>+ Nouvelle catégorie…</option>
            </select>
          </label>
          {dishForm.categoryId === NEW_CATEGORY && (
            <label className="restaurant-field">
              <span>Nom de la nouvelle catégorie</span>
              <input
                maxLength={80}
                onChange={(event) => setDishForm({ ...dishForm, newCategory: event.target.value })}
                placeholder="Ex. Plats, Boissons"
                required
                value={dishForm.newCategory}
              />
            </label>
          )}
          <label className="restaurant-field">
            <span>Description</span>
            <textarea
              maxLength={1000}
              onChange={(event) => setDishForm({ ...dishForm, description: event.target.value })}
              rows={2}
              value={dishForm.description}
            />
          </label>
          <label className="restaurant-field">
            <span>Prix en FCFA</span>
            <input
              min="0"
              onChange={(event) => setDishForm({ ...dishForm, price: event.target.value })}
              required
              type="number"
              value={dishForm.price}
            />
          </label>
          <PhotoPicker
            error={photoError}
            id="dish-photo"
            label="Photo du plat"
            onChange={(event) => {
              const file = event.target.files?.[0] ?? null;
              const error = checkPhoto(file);
              setPhotoError(error);
              setDishPhoto(error ? null : file);
              if (error) event.target.value = '';
            }}
            previewUrl={dishPhotoPreview || dishForm.photo}
          />
        </FormModal>
      )}

      {dialog?.kind === 'refuse' && (
        <ActionDialog
          confirmLabel="Confirmer le refus"
          description={`Le client sera informé et le remboursement sera déclenché pour la commande n° ${dialog.order.number}.`}
          onCancel={() => setDialog(null)}
          onConfirm={confirmDialog}
          reason={reason}
          requiresReason
          saving={saving}
          setReason={setReason}
          title="Refuser cette commande ?"
        />
      )}
      {dialog?.kind === 'deleteDish' && (
        <ActionDialog
          confirmLabel="Supprimer le plat"
          description={`« ${dialog.dish.name} » sera retiré du menu. Cette action est irréversible.`}
          onCancel={() => setDialog(null)}
          onConfirm={confirmDialog}
          reason=""
          requiresReason={false}
          saving={saving}
          setReason={() => {}}
          title="Supprimer ce plat ?"
        />
      )}
      {dialog?.kind === 'deleteCategory' && (
        <ActionDialog
          confirmLabel="Supprimer la catégorie"
          description={`« ${dialog.category.name} » sera supprimée (elle doit être vide).`}
          onCancel={() => setDialog(null)}
          onConfirm={confirmDialog}
          reason=""
          requiresReason={false}
          saving={saving}
          setReason={() => {}}
          title="Supprimer cette catégorie ?"
        />
      )}
    </main>
  );
}
