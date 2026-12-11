// Panier conserve cote serveur (F-20) : il survit a la deconnexion et suit le client
// sur tous ses appareils. Un seul restaurant par panier (F-21) : le serveur renvoie 409
// avec details.requiresConfirmation, et l'interface redemande avec confirmReplace.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { api } from '../../shared/api/client.js';
import { useAuth } from '../../app/providers.jsx';

const CartContext = createContext(null);

const emptyCart = {
  id: null,
  restaurant: null,
  items: [],
  itemCount: 0,
  subtotal: 0,
  deliveryFee: 0,
  total: 0,
};

export function CartProvider({ children }) {
  const { user } = useAuth();
  const isClient = user?.role === 'CLIENT';
  const [cart, setCart] = useState(emptyCart);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    if (!isClient) {
      setCart(emptyCart);
      return emptyCart;
    }
    setLoading(true);
    try {
      const next = await api('/cart');
      setCart(next);
      setError('');
      return next;
    } catch (err) {
      setError(err.message);
      return null;
    } finally {
      setLoading(false);
    }
  }, [isClient]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Rebond de l'icone du panier quand le nombre d'articles augmente (classe CSS rejouee ;
  // mouvement reduit : aucune animation, voir client.css).
  const previousCount = useRef(cart.itemCount ?? 0);
  useEffect(() => {
    const count = cart.itemCount ?? 0;
    if (count > previousCount.current) {
      document.querySelectorAll('.cart-button').forEach((button) => {
        button.classList.remove('is-bumping');
        void button.offsetWidth;
        button.classList.add('is-bumping');
      });
    }
    previousCount.current = count;
  }, [cart.itemCount]);

  // Renvoie 'added', 'replace-required' (avec le restaurant actuel) ou 'login-required'.
  const addItem = useCallback(
    async ({ dishId, quantity = 1, optionIds = [] }, { confirmReplace = false } = {}) => {
      if (!isClient) return { status: 'login-required' };
      try {
        const next = await api('/cart/items', {
          method: 'POST',
          body: { dishId, quantity, optionIds, ...(confirmReplace && { confirmReplace: true }) },
        });
        setCart(next);
        return { status: 'added' };
      } catch (err) {
        if (err.status === 409 && err.details?.requiresConfirmation) {
          return { status: 'replace-required', currentRestaurant: err.details.currentRestaurant };
        }
        throw err;
      }
    },
    [isClient],
  );

  const updateQuantity = useCallback(async (itemId, quantity) => {
    const next = await api(`/cart/items/${itemId}`, { method: 'PATCH', body: { quantity } });
    setCart(next);
  }, []);

  const removeItem = useCallback(async (itemId) => {
    const next = await api(`/cart/items/${itemId}`, { method: 'DELETE' });
    setCart(next ?? emptyCart);
  }, []);

  const clearCart = useCallback(async () => {
    await api('/cart', { method: 'DELETE' });
    setCart(emptyCart);
  }, []);

  const value = useMemo(
    () => ({
      cart,
      itemCount: cart.itemCount ?? 0,
      subtotalXaf: cart.subtotal ?? 0,
      loading,
      error,
      isClient,
      refresh,
      addItem,
      updateQuantity,
      removeItem,
      clearCart,
    }),
    [cart, loading, error, isClient, refresh, addItem, updateQuantity, removeItem, clearCart],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) throw new Error('useCart doit être utilisé dans un CartProvider.');
  return context;
}
