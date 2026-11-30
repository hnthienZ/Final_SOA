import { useEffect } from 'react';
import { BrowserRouter, Link, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext.jsx';
import { CartProvider } from './context/CartContext.jsx';
import { ConfirmProvider } from './context/ConfirmContext.jsx';
import { ToastProvider } from './context/ToastContext.jsx';
import { RequireAdmin, RequireAuth } from './components/guards/ProtectedRoute.jsx';
import EmptyState from './components/ui/EmptyState.jsx';

import StoreLayout from './layouts/StoreLayout.jsx';
import AdminLayout from './layouts/AdminLayout.jsx';

import HomePage from './pages/store/HomePage.jsx';
import ProductDetailPage from './pages/store/ProductDetailPage.jsx';
import CartPage from './pages/store/CartPage.jsx';
import CheckoutPage from './pages/store/CheckoutPage.jsx';
import VnpayReturnPage from './pages/store/VnpayReturnPage.jsx';
import OrdersPage from './pages/store/OrdersPage.jsx';
import OrderDetailPage from './pages/store/OrderDetailPage.jsx';
import NotificationsPage from './pages/store/NotificationsPage.jsx';
import AccountPage from './pages/store/AccountPage.jsx';
import AuthPage from './pages/store/AuthPage.jsx';

import AdminDashboardPage from './pages/admin/AdminDashboardPage.jsx';
import AdminOrdersPage from './pages/admin/AdminOrdersPage.jsx';
import AdminProductsPage from './pages/admin/AdminProductsPage.jsx';
import AdminCategoriesPage from './pages/admin/AdminCategoriesPage.jsx';
import AdminInventoryPage from './pages/admin/AdminInventoryPage.jsx';
import AdminPaymentsPage from './pages/admin/AdminPaymentsPage.jsx';
import AdminCustomersPage from './pages/admin/AdminCustomersPage.jsx';
import AdminNotificationsPage from './pages/admin/AdminNotificationsPage.jsx';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [pathname]);
  return null;
}

function NotFoundPage() {
  return (
    <div className="container page-section">
      <EmptyState
        title="404 — Trang không tồn tại"
        description="Đường dẫn bạn truy cập không tồn tại hoặc đã được di chuyển."
        action={
          <Link to="/" className="btn btn--primary btn--editorial">
            Quay về trang chủ ATELIER
          </Link>
        }
      />
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <ConfirmProvider>
          <AuthProvider>
            <CartProvider>
              <ScrollToTop />
              <Routes>
                {/* Storefront Interface */}
                <Route element={<StoreLayout />}>
                  <Route path="/" element={<HomePage />} />
                  <Route path="/shop" element={<HomePage />} />
                  <Route path="/products/:id" element={<ProductDetailPage />} />
                  <Route path="/login" element={<AuthPage mode="login" />} />
                  <Route path="/register" element={<AuthPage mode="register" />} />
                  <Route path="/payment/vnpay-return" element={<VnpayReturnPage />} />

                  <Route element={<RequireAuth />}>
                    <Route path="/cart" element={<CartPage />} />
                    <Route path="/checkout" element={<CheckoutPage />} />
                    <Route path="/orders" element={<OrdersPage />} />
                    <Route path="/orders/:id" element={<OrderDetailPage />} />
                    <Route path="/notifications" element={<NotificationsPage />} />
                    <Route path="/account" element={<AccountPage />} />
                  </Route>

                  <Route path="*" element={<NotFoundPage />} />
                </Route>

                {/* Admin SaaS Back-Office */}
                <Route
                  path="/admin"
                  element={
                    <RequireAdmin>
                      <AdminLayout />
                    </RequireAdmin>
                  }
                >
                  <Route index element={<AdminDashboardPage />} />
                  <Route path="orders" element={<AdminOrdersPage />} />
                  <Route path="products" element={<AdminProductsPage />} />
                  <Route path="categories" element={<AdminCategoriesPage />} />
                  <Route path="inventory" element={<AdminInventoryPage />} />
                  <Route path="payments" element={<AdminPaymentsPage />} />
                  <Route path="customers" element={<AdminCustomersPage />} />
                  <Route path="notifications" element={<AdminNotificationsPage />} />
                </Route>
              </Routes>
            </CartProvider>
          </AuthProvider>
        </ConfirmProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}
