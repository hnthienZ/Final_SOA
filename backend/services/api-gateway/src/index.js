'use strict';

const express = require('express');
const jwt = require('jsonwebtoken');
const { randomUUID } = require('crypto');
const { createProxyMiddleware } = require('http-proxy-middleware');
const { createLogger } = require('../../../shared/logger');
const { createMetrics, normalizeRoute } = require('../../../shared/metrics');
const { openApiSpec, renderSwaggerUi } = require('./openapi');

const log = createLogger('api-gateway');
const metrics = createMetrics('api-gateway');
const rbacCounter = metrics.registry.counter('fashion_gateway_auth_decisions_total', 'Quyết định xác thực/phân quyền tại Gateway');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', true);

const TARGETS = {
  auth: process.env.AUTH_URL || 'http://auth-service:8001',
  product: process.env.PRODUCT_URL || 'http://product-service:8002',
  inventory: process.env.INVENTORY_URL || 'http://inventory-service:8003',
  order: process.env.ORDER_URL || 'http://order-service:8004',
  payment: process.env.PAYMENT_URL || 'http://payment-service:8006',
};

// CORS & Request ID
app.use((req, res, next) => {
  req.id = req.headers['x-request-id'] || randomUUID();
  res.setHeader('x-request-id', req.id);
  res.setHeader('Access-Control-Allow-Origin', process.env.CORS_ORIGIN || '*');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-Request-Id');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(204);

  // Loại bỏ hoàn toàn header nhạy cảm từ phía ngoài để chống giả mạo danh tính
  delete req.headers['x-user-id'];
  delete req.headers['x-user-email'];
  delete req.headers['x-user-role'];
  delete req.headers['x-user-name'];
  delete req.headers['x-internal-secret'];
  return next();
});

// Rate limiter nhẹ theo IP (mặc định 400 req / phút)
const rateBuckets = new Map();
const RATE_LIMIT = Number(process.env.RATE_LIMIT_PER_MIN || 400);
setInterval(() => rateBuckets.clear(), 60 * 1000).unref();

app.use((req, res, next) => {
  if (req.path === '/metrics' || req.path === '/health' || req.path === '/api/health') return next();
  const ip = req.ip || 'unknown';
  const count = (rateBuckets.get(ip) || 0) + 1;
  rateBuckets.set(ip, count);
  if (count > RATE_LIMIT) {
    return res.status(429).json({ error: 'Quá nhiều yêu cầu, vui lòng thử lại sau ít giây', code: 'RATE_LIMITED' });
  }
  return next();
});

app.use((req, _res, next) => {
  req.metricsRoute = normalizeRoute(req.path);
  next();
});
app.use(metrics.middleware);
app.get('/metrics', metrics.handler);

// --- Health & OpenAPI Documentation ---

async function checkServicesHealth() {
  const entries = await Promise.all(
    Object.entries(TARGETS).map(async ([name, baseUrl]) => {
      const started = Date.now();
      try {
        const res = await fetch(`${baseUrl}/health`, { signal: AbortSignal.timeout(3000) });
        const details = await res.json().catch(() => ({}));
        return [name, { status: res.ok ? 'UP' : 'DOWN', latencyMs: Date.now() - started, details }];
      } catch (error) {
        return [name, { status: 'DOWN', latencyMs: Date.now() - started, error: error.message }];
      }
    }),
  );
  const services = Object.fromEntries(entries);
  const allUp = Object.values(services).every((s) => s.status === 'UP');
  return { allUp, payload: { status: allUp ? 'UP' : 'DEGRADED', gateway: 'UP', services } };
}

app.get(['/health', '/api/health'], async (_req, res) => {
  const { allUp, payload } = await checkServicesHealth();
  res.status(allUp ? 200 : 503).json(payload);
});

app.get(['/openapi.json', '/api/openapi.json'], (_req, res) => res.json(openApiSpec));
app.get(['/docs', '/api/docs'], (_req, res) => res.type('html').send(renderSwaggerUi('/api/openapi.json')));

// --- Security: Chặn /internal và xác thực JWT + RBAC ---

app.use((req, res, next) => {
  if (/(^|\/)internal(\/|$)/i.test(req.path)) {
    rbacCounter.inc({ decision: 'blocked_internal' });
    return res.status(403).json({ error: 'Không được phép truy cập endpoint nội bộ', code: 'FORBIDDEN_INTERNAL' });
  }
  // Hỗ trợ cả khi ai đó gọi trực tiếp /admin/* không qua /api
  if (req.path.startsWith('/admin')) {
    req.url = `/api${req.url}`;
  }
  return next();
});

function isPublicRoute(method, subPath) {
  if (method === 'POST' && (subPath === '/auth/login' || subPath === '/auth/register')) return true;
  if (method === 'GET' && subPath === '/categories') return true;
  if (method === 'GET' && (subPath === '/products' || subPath.startsWith('/products/'))) return true;
  if (method === 'GET' && subPath.startsWith('/media/')) return true;
  if (method === 'GET' && /^\/inventory\/[^/]+$/.test(subPath)) return true;
  if (
    method === 'GET' &&
    (subPath === '/payments/vnpay/return' ||
      subPath === '/payments/vnpay/ipn' ||
      subPath === '/payments/vnpay/sandbox')
  ) {
    return true;
  }
  if (method === 'POST' && subPath === '/payments/vnpay/sandbox/complete') return true;
  return false;
}

function resolveUpstream(subPath) {
  if (
    subPath === '/auth' ||
    subPath.startsWith('/auth/') ||
    subPath === '/users' ||
    subPath.startsWith('/users/') ||
    subPath === '/admin/users' ||
    subPath.startsWith('/admin/users/')
  ) {
    return TARGETS.auth;
  }
  if (
    subPath === '/categories' ||
    subPath.startsWith('/categories/') ||
    subPath === '/products' ||
    subPath.startsWith('/products/') ||
    subPath.startsWith('/media/') ||
    subPath === '/admin/products' ||
    subPath.startsWith('/admin/products/') ||
    subPath === '/admin/categories' ||
    subPath.startsWith('/admin/categories/') ||
    subPath === '/admin/uploads'
  ) {
    return TARGETS.product;
  }
  if (
    subPath === '/inventory' ||
    subPath.startsWith('/inventory/') ||
    subPath === '/admin/inventory' ||
    subPath.startsWith('/admin/inventory/')
  ) {
    return TARGETS.inventory;
  }
  if (
    subPath === '/cart' ||
    subPath.startsWith('/cart/') ||
    subPath === '/orders' ||
    subPath.startsWith('/orders/') ||
    subPath === '/admin/orders' ||
    subPath.startsWith('/admin/orders/') ||
    subPath === '/admin/reports' ||
    subPath.startsWith('/admin/reports/')
  ) {
    return TARGETS.order;
  }
  if (
    subPath === '/payments' ||
    subPath.startsWith('/payments/') ||
    subPath === '/notifications' ||
    subPath.startsWith('/notifications/') ||
    subPath === '/admin/payments' ||
    subPath.startsWith('/admin/payments/') ||
    subPath === '/admin/notifications' ||
    subPath.startsWith('/admin/notifications/')
  ) {
    return TARGETS.payment;
  }
  return null;
}

async function verifyJwtAndAccount(req, res) {
  const header = String(req.headers.authorization || '');
  const token = header.replace(/^Bearer\s+/i, '').trim();
  if (!token) {
    rbacCounter.inc({ decision: 'missing_token' });
    res.status(401).json({ error: 'Yêu cầu đăng nhập (thiếu Bearer Token)', code: 'UNAUTHORIZED' });
    return null;
  }

  try {
    jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    rbacCounter.inc({ decision: 'invalid_token' });
    res.status(401).json({ error: 'Token không hợp lệ hoặc đã hết hạn', code: 'INVALID_TOKEN' });
    return null;
  }

  try {
    const authRes = await fetch(`${TARGETS.auth}/auth/verify`, {
      headers: { authorization: `Bearer ${token}`, 'x-request-id': req.id },
      signal: AbortSignal.timeout(4000),
    });
    const body = await authRes.json().catch(() => ({}));
    if (!authRes.ok) {
      rbacCounter.inc({ decision: authRes.status === 403 ? 'account_locked' : 'auth_rejected' });
      res.status(authRes.status).json({
        error: body.error || 'Không thể xác thực tài khoản',
        code: body.code || 'AUTH_REJECTED',
      });
      return null;
    }
    return body;
  } catch (error) {
    log.error('auth-service unreachable during token verification', { error: error.message });
    res.status(503).json({ error: 'Dịch vụ xác thực tạm thời gián đoạn', code: 'AUTH_UNAVAILABLE' });
    return null;
  }
}

// Tạo sẵn một proxy instance cho mỗi upstream để tái sử dụng kết nối
const proxies = Object.fromEntries(
  Object.entries(TARGETS).map(([key, target]) => [
    key,
    createProxyMiddleware({
      target,
      changeOrigin: true,
      proxyTimeout: 15000,
      timeout: 15000,
      pathRewrite: (_path, req) => {
        const raw = req.originalUrl || req.url || '/';
        const normalized = raw.startsWith('/api') ? raw : `/api${raw}`;
        return normalized.replace(/^\/api(?=\/|$|\?)/, '') || '/';
      },
      on: {
        proxyReq(proxyReq, req) {
          proxyReq.setHeader('x-request-id', req.id);
          if (req.authenticatedUser) {
            proxyReq.setHeader('x-user-id', String(req.authenticatedUser.id));
            proxyReq.setHeader('x-user-email', String(req.authenticatedUser.email || ''));
            proxyReq.setHeader('x-user-role', String(req.authenticatedUser.role || 'CUSTOMER'));
            proxyReq.setHeader('x-user-name', encodeURIComponent(String(req.authenticatedUser.name || '')));
          }
        },
        error(err, req, res) {
          log.error('upstream proxy error', { path: req.originalUrl, error: err.message });
          if (!res.headersSent) {
            res.status(502).json({ error: 'Microservice đích tạm thời không khả dụng', code: 'BAD_GATEWAY' });
          }
        },
      },
    }),
  ]),
);

function proxyByTarget(target) {
  const entry = Object.entries(TARGETS).find(([, url]) => url === target);
  return entry ? proxies[entry[0]] : null;
}

app.use('/api', async (req, res, next) => {
  const subPath = req.path || '/';
  const target = resolveUpstream(subPath);
  if (!target) {
    return res.status(404).json({ error: `Không tìm thấy API ${req.method} /api${subPath}`, code: 'API_NOT_FOUND' });
  }

  const started = Date.now();
  res.on('finish', () => {
    log.info('gateway', {
      method: req.method,
      path: req.originalUrl,
      status: res.statusCode,
      ms: Date.now() - started,
      requestId: req.id,
    });
  });

  if (!isPublicRoute(req.method, subPath)) {
    const user = await verifyJwtAndAccount(req, res);
    if (!user) return undefined;

    const requiresAdmin = subPath === '/admin' || subPath.startsWith('/admin/');
    if (requiresAdmin && user.role !== 'ADMIN') {
      rbacCounter.inc({ decision: 'forbidden_admin' });
      return res.status(403).json({
        error: 'Truy cập bị từ chối: Yêu cầu quyền Quản trị viên (ROLE_ADMIN)',
        code: 'FORBIDDEN_ADMIN',
      });
    }

    rbacCounter.inc({ decision: requiresAdmin ? 'allow_admin' : 'allow_user' });
    req.authenticatedUser = user;
  } else {
    rbacCounter.inc({ decision: 'allow_public' });
  }

  const proxy = proxyByTarget(target);
  return proxy(req, res, next);
});

app.use((req, res) => {
  res.status(404).json({ error: `Không tìm thấy đường dẫn ${req.path}`, code: 'NOT_FOUND' });
});

const port = Number(process.env.PORT || 8000);
app.listen(port, () => log.info('api-gateway listening', { port }));
