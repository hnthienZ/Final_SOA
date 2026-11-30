/**
 * Domain-grouped API calls. Each function maps 1:1 to an endpoint in docs/API_CONTRACT.md.
 */
import { api, toQuery } from './client.js';

const enc = encodeURIComponent;

export const authApi = {
  login: (payload) => api.post('/auth/login', payload),
  register: (payload) => api.post('/auth/register', payload),
};

export const userApi = {
  me: () => api.get('/users/me'),
  updateMe: (payload) => api.put('/users/me', payload),
  changePassword: (payload) => api.put('/users/me/password', payload),
  addresses: () => api.get('/users/me/addresses'),
  createAddress: (payload) => api.post('/users/me/addresses', payload),
  updateAddress: (id, payload) => api.put(`/users/me/addresses/${id}`, payload),
  deleteAddress: (id) => api.delete(`/users/me/addresses/${id}`),
};

export const catalogApi = {
  categories: () => api.get('/categories'),
  products: (params) => api.get(`/products${toQuery(params)}`),
  facets: () => api.get('/products/facets'),
  product: (id) => api.get(`/products/${enc(id)}`),
  stock: (productId) => api.get(`/inventory/${enc(productId)}`),
};

export const cartApi = {
  get: () => api.get('/cart'),
  add: (item) => api.post('/cart/items', item),
  setQuantity: (item) => api.put('/cart/items', item),
  remove: (key) => api.delete(`/cart/items/${enc(key)}`),
  clear: () => api.delete('/cart'),
};

export const orderApi = {
  create: (payload) => api.post('/orders', payload),
  list: () => api.get('/orders'),
  get: (id) => api.get(`/orders/${enc(id)}`),
  cancel: (id, reason) => api.post(`/orders/${enc(id)}/cancel`, { reason }),
};

export const paymentApi = {
  createVnpay: (orderId, bankCode) =>
    api.post('/payments/vnpay/create', {
      orderId,
      ...(bankCode ? { bankCode } : {}),
      returnUrl: `${window.location.origin}/payment/vnpay-return`,
    }),
  verifyVnpayReturn: (queryString) => api.get(`/payments/vnpay/return${queryString}`),
  mine: () => api.get('/payments/my'),
  notifications: () => api.get('/notifications'),
};

export const systemApi = {
  health: () => api.get('/health'),
};

export const adminApi = {
  // Reports
  report: (days = 30) => api.get(`/admin/reports/summary${toQuery({ days })}`),

  // Orders
  orders: (params) => api.get(`/admin/orders${toQuery(params)}`),
  order: (id) => api.get(`/admin/orders/${enc(id)}`),
  updateOrderStatus: (id, status, note) => api.patch(`/admin/orders/${enc(id)}/status`, { status, note }),

  // Catalog
  products: (params) => api.get(`/admin/products${toQuery(params)}`),
  createProduct: (payload) => api.post('/admin/products', payload),
  updateProduct: (id, payload) => api.put(`/admin/products/${enc(id)}`, payload),
  deleteProduct: (id) => api.delete(`/admin/products/${enc(id)}`),
  createCategory: (payload) => api.post('/admin/categories', payload),
  updateCategory: (id, payload) => api.put(`/admin/categories/${enc(id)}`, payload),
  deleteCategory: (id) => api.delete(`/admin/categories/${enc(id)}`),
  upload: (file) => {
    const form = new FormData();
    form.append('file', file);
    return api.post('/admin/uploads', form);
  },

  // Inventory
  inventory: (params) => api.get(`/admin/inventory${toQuery(params)}`),
  inventorySummary: () => api.get('/admin/inventory/summary'),
  receive: (payload) => api.post('/admin/inventory/receipts', payload),
  issue: (payload) => api.post('/admin/inventory/issues', payload),
  setThreshold: (payload) => api.put('/admin/inventory/threshold', payload),
  movements: (params) => api.get(`/admin/inventory/movements${toQuery(params)}`),

  // Payments & notifications
  payments: (params) => api.get(`/admin/payments${toQuery(params)}`),
  paymentSummary: () => api.get('/admin/payments/summary'),
  notifications: () => api.get('/admin/notifications'),
  notificationConfig: () => api.get('/admin/notifications/config'),
  sendTestEmail: (to) => api.post('/admin/notifications/test', { to }),

  // Customers
  users: (search) => api.get(`/admin/users${toQuery({ search })}`),
  setUserActive: (id, active) => api.patch(`/admin/users/${id}/status`, { active }),
};
