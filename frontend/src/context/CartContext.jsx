import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { cartApi } from '../api/services.js';
import { useAuth } from './AuthContext.jsx';

const EMPTY_CART = { items: [], subtotal: 0, shippingFee: 0, total: 0, count: 0 };

const CartContext = createContext(null);

/**
 * Server-side cart (stored in Redis by the Order service).
 * Every mutation returns the full cart, which replaces local state.
 */
export function CartProvider({ children }) {
  const { isAuthenticated } = useAuth();
  const [cart, setCart] = useState(EMPTY_CART);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    if (!isAuthenticated) {
      setCart(EMPTY_CART);
      return EMPTY_CART;
    }
    setLoading(true);
    try {
      const data = (await cartApi.get()) || EMPTY_CART;
      setCart(data);
      return data;
    } catch {
      setCart(EMPTY_CART);
      return EMPTY_CART;
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const apply = useCallback(async (promise) => {
    const data = (await promise) || EMPTY_CART;
    setCart(data);
    return data;
  }, []);

  const value = useMemo(
    () => ({
      cart,
      loading,
      count: cart.count || 0,
      refresh,
      addItem: (item) => apply(cartApi.add(item)),
      setQuantity: (item) => apply(cartApi.setQuantity(item)),
      removeItem: (key) => apply(cartApi.remove(key)),
      clear: () => apply(cartApi.clear()),
      reset: () => setCart(EMPTY_CART),
    }),
    [cart, loading, refresh, apply],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) throw new Error('useCart must be used within CartProvider');
  return context;
}
