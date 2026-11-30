/**
 * Thin fetch wrapper for the API Gateway.
 * - Prefixes every path with `/api`
 * - Adds the Bearer token stored in localStorage
 * - Parses JSON and throws an Error carrying the backend `error` message
 * - Clears the session on 401 (expired / invalid token)
 */

export const SESSION_KEY = 'atelier.session';
export const SESSION_CLEARED_EVENT = 'atelier:session-cleared';

const API_BASE = '/api';

export function readSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function writeSession(session) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export function clearSession() {
  localStorage.removeItem(SESSION_KEY);
  window.dispatchEvent(new Event(SESSION_CLEARED_EVENT));
}

export class ApiError extends Error {
  constructor(message, status, code) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

const STATUS_MESSAGES = {
  400: 'Dữ liệu không hợp lệ.',
  401: 'Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.',
  403: 'Bạn không có quyền thực hiện thao tác này.',
  404: 'Không tìm thấy dữ liệu.',
  409: 'Thao tác bị xung đột với dữ liệu hiện tại.',
  429: 'Bạn thao tác quá nhanh, vui lòng thử lại sau.',
  502: 'Dịch vụ tạm thời không khả dụng.',
  503: 'Dịch vụ tạm thời không khả dụng.',
};

/** Build a query string from an object, skipping empty values. */
export function toQuery(params = {}) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') search.set(key, value);
  });
  const qs = search.toString();
  return qs ? `?${qs}` : '';
}

export async function request(path, { method = 'GET', body, headers = {}, signal } = {}) {
  const session = readSession();
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;

  const finalHeaders = { Accept: 'application/json', ...headers };
  if (body !== undefined && !isFormData) finalHeaders['Content-Type'] = 'application/json';
  if (session?.token) finalHeaders.Authorization = `Bearer ${session.token}`;

  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      headers: finalHeaders,
      body: body === undefined ? undefined : isFormData ? body : JSON.stringify(body),
      signal,
    });
  } catch (networkError) {
    if (networkError.name === 'AbortError') throw networkError;
    throw new ApiError('Không thể kết nối tới máy chủ. Vui lòng kiểm tra kết nối.', 0);
  }

  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (!response.ok) {
    if (response.status === 401 && session?.token) clearSession();
    const message =
      (data && typeof data === 'object' && (data.error || data.message)) ||
      STATUS_MESSAGES[response.status] ||
      `Lỗi máy chủ (${response.status}).`;
    throw new ApiError(message, response.status, data?.code);
  }

  return data;
}

export const api = {
  get: (path, options) => request(path, { ...options, method: 'GET' }),
  post: (path, body, options) => request(path, { ...options, method: 'POST', body }),
  put: (path, body, options) => request(path, { ...options, method: 'PUT', body }),
  patch: (path, body, options) => request(path, { ...options, method: 'PATCH', body }),
  delete: (path, options) => request(path, { ...options, method: 'DELETE' }),
};
