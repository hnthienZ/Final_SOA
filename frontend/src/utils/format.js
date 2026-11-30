/** Formatting helpers and shared Vietnamese labels. */

const moneyFormatter = new Intl.NumberFormat('vi-VN', {
  style: 'currency',
  currency: 'VND',
  maximumFractionDigits: 0,
});

const compactFormatter = new Intl.NumberFormat('vi-VN', {
  notation: 'compact',
  maximumFractionDigits: 1,
});

export const formatMoney = (value) => moneyFormatter.format(Number(value) || 0);
export const formatCompact = (value) => compactFormatter.format(Number(value) || 0);
export const formatNumber = (value) => new Intl.NumberFormat('vi-VN').format(Number(value) || 0);

export function formatDate(value, withTime = true) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  });
}

export const ORDER_STATUS = {
  PENDING: { label: 'Chờ duyệt', tone: 'warning' },
  CONFIRMED: { label: 'Đã duyệt', tone: 'info' },
  SHIPPING: { label: 'Đang giao', tone: 'primary' },
  COMPLETED: { label: 'Hoàn tất', tone: 'success' },
  CANCELLED: { label: 'Đã hủy', tone: 'danger' },
};

export const ORDER_FLOW = ['PENDING', 'CONFIRMED', 'SHIPPING', 'COMPLETED'];

/** Valid admin transitions according to the order state machine. */
export const ORDER_TRANSITIONS = {
  PENDING: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['SHIPPING', 'CANCELLED'],
  SHIPPING: ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
};

export const TRANSITION_ACTION_LABEL = {
  CONFIRMED: 'Duyệt đơn',
  SHIPPING: 'Chuyển giao hàng',
  COMPLETED: 'Hoàn tất',
  CANCELLED: 'Hủy đơn',
};

export const PAYMENT_STATUS = {
  PENDING: { label: 'Đang xử lý', tone: 'warning' },
  UNPAID: { label: 'Chưa thanh toán', tone: 'neutral' },
  PAID: { label: 'Đã thanh toán', tone: 'success' },
  FAILED: { label: 'Thất bại', tone: 'danger' },
  REFUNDED: { label: 'Đã hoàn tiền', tone: 'info' },
};

export const PAYMENT_METHOD = {
  COD: 'Thanh toán khi nhận hàng (COD)',
  VNPAY: 'VNPay',
};

export const MOVEMENT_REASON = {
  RECEIPT: { label: 'Nhập kho', tone: 'success' },
  ISSUE: { label: 'Xuất kho', tone: 'warning' },
  ORDER_COMMIT: { label: 'Bán hàng', tone: 'primary' },
  ORDER_RETURN: { label: 'Hoàn kho', tone: 'info' },
  ADJUSTMENT: { label: 'Điều chỉnh', tone: 'neutral' },
};

export const SIZE_ORDER = ['S', 'M', 'L', 'XL', 'OS'];

export const sortSizes = (sizes) =>
  [...sizes].sort((a, b) => {
    const ia = SIZE_ORDER.indexOf(a);
    const ib = SIZE_ORDER.indexOf(b);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });

export const productImage = (product) =>
  product?.images?.[0] || product?.image || '';

export const FALLBACK_IMAGE =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 600 800'%3E%3Crect width='600' height='800' fill='%23f5f5f4'/%3E%3Ctext x='50%25' y='48%25' dominant-baseline='middle' text-anchor='middle' font-family='Georgia,serif' font-size='28' letter-spacing='6' fill='%23a8a29e'%3EATELIER%3C/text%3E%3Ctext x='50%25' y='54%25' dominant-baseline='middle' text-anchor='middle' font-family='sans-serif' font-size='13' fill='%23a8a29e'%3EESSENTIAL%20COLLECTION%3C/text%3E%3C/svg%3E";

export const COLOR_PRESETS = [
  { name: 'Đen', hex: '#1c1917' },
  { name: 'Trắng', hex: '#fafaf9' },
  { name: 'Kem', hex: '#f5efe6' },
  { name: 'Be', hex: '#d6c7b2' },
  { name: 'Nâu', hex: '#6f4e37' },
  { name: 'Xám', hex: '#78716c' },
  { name: 'Xanh Navy', hex: '#1e293b' },
  { name: 'Xanh Rêu', hex: '#3f6212' },
  { name: 'Xanh Dương', hex: '#2563eb' },
  { name: 'Đỏ Đô', hex: '#7f1d1d' },
  { name: 'Hồng Phấn', hex: '#f4dce0' },
];

const COLOR_HEX_LOOKUP = {
  đen: '#1c1917',
  black: '#1c1917',
  trắng: '#fafaf9',
  'trắng ngà': '#f8f5f0',
  white: '#fafaf9',
  kem: '#f5efe6',
  cream: '#f5efe6',
  be: '#d6c7b2',
  beige: '#d6c7b2',
  nâu: '#6f4e37',
  'nâu đất': '#7c5841',
  brown: '#6f4e37',
  camel: '#b88b58',
  xám: '#78716c',
  'xám chì': '#44403c',
  'xám nhạt': '#d6d3d1',
  grey: '#78716c',
  gray: '#78716c',
  navy: '#1e293b',
  'xanh navy': '#1e293b',
  'xanh đen': '#172554',
  'xanh rêu': '#3f6212',
  olive: '#4d5d3b',
  'xanh dương': '#2563eb',
  'xanh nhạt': '#bfdbfe',
  đỏ: '#b91c1c',
  'đỏ đô': '#7f1d1d',
  burgundy: '#7f1d1d',
  hồng: '#e8b4b8',
  'hồng phấn': '#f4dce0',
  vàng: '#ca8a04',
};

export function resolveColorHex(colorName, explicitHex) {
  if (explicitHex) return explicitHex;
  if (!colorName) return '#a8a29e';
  const normalized = String(colorName).trim().toLowerCase();
  if (COLOR_HEX_LOOKUP[normalized]) return COLOR_HEX_LOOKUP[normalized];
  const partial = Object.entries(COLOR_HEX_LOOKUP).find(([k]) => normalized.includes(k));
  return partial ? partial[1] : '#a8a29e';
}

export const NOTIFICATION_EVENT_LABEL = {
  'order.created': { label: 'Đã tiếp nhận đơn', tone: 'info' },
  ORDER_CREATED: { label: 'Đã tiếp nhận đơn', tone: 'info' },
  'order.confirmed': { label: 'Xác nhận đơn hàng', tone: 'primary' },
  ORDER_CONFIRMED: { label: 'Xác nhận đơn hàng', tone: 'primary' },
  'order.shipping': { label: 'Đang giao hàng', tone: 'primary' },
  ORDER_SHIPPING: { label: 'Đang giao hàng', tone: 'primary' },
  'order.completed': { label: 'Giao hàng thành công', tone: 'success' },
  ORDER_COMPLETED: { label: 'Giao hàng thành công', tone: 'success' },
  'order.cancelled': { label: 'Hủy đơn hàng', tone: 'danger' },
  ORDER_CANCELLED: { label: 'Hủy đơn hàng', tone: 'danger' },
  'payment.success': { label: 'Thanh toán thành công', tone: 'success' },
  PAYMENT_SUCCESS: { label: 'Thanh toán thành công', tone: 'success' },
  'payment.failed': { label: 'Thanh toán thất bại', tone: 'danger' },
  PAYMENT_FAILED: { label: 'Thanh toán thất bại', tone: 'danger' },
  'payment.refunded': { label: 'Đã hoàn tiền', tone: 'info' },
  PAYMENT_REFUNDED: { label: 'Đã hoàn tiền', tone: 'info' },
};

export const FREE_SHIPPING_THRESHOLD = 500000;
export const STANDARD_SHIPPING_FEE = 30000;

export const PHONE_PATTERN = /^(0|\+84)\d{9,10}$/;
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
