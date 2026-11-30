'use strict';

const { randomUUID } = require('crypto');
const { createLogger } = require('./logger');
const { createMetrics } = require('./metrics');
const { HttpError, forbidden, unauthorized } = require('./errors');

// Các dependency npm được cài trong thư mục của từng service → resolve từ entrypoint của service.
const express = require.main.require('express');

/** Bọc async handler để lỗi được chuyển tới error middleware. */
const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/**
 * Đọc danh tính người dùng do API Gateway gắn vào header sau khi đã xác thực JWT.
 * Service tin header này vì chỉ Gateway được expose ra ngoài mạng Docker (defense in depth:
 * vẫn kiểm tra quyền lại ở service).
 */
function identity(req, _res, next) {
  const id = req.headers['x-user-id'];
  req.user = id
    ? {
        id: String(id),
        email: String(req.headers['x-user-email'] || ''),
        role: String(req.headers['x-user-role'] || 'CUSTOMER'),
        name: decodeURIComponent(String(req.headers['x-user-name'] || '')),
      }
    : null;
  next();
}

const requireUser = (req, _res, next) => (req.user ? next() : next(unauthorized()));
const requireAdmin = (req, _res, next) => {
  if (!req.user) return next(unauthorized());
  if (req.user.role !== 'ADMIN') return next(forbidden('Chỉ quản trị viên (ROLE_ADMIN) được phép'));
  return next();
};

/** Bảo vệ endpoint nội bộ service-to-service bằng shared secret. */
const requireInternal = (req, _res, next) => {
  if (!process.env.INTERNAL_SECRET || req.headers['x-internal-secret'] !== process.env.INTERNAL_SECRET) {
    return next(forbidden('Endpoint nội bộ', 'INTERNAL_ONLY'));
  }
  return next();
};

/**
 * Tạo ứng dụng Express chuẩn cho mọi service: request-id, log truy cập, metrics, JSON body,
 * health check và xử lý lỗi thống nhất.
 */
function createService(name, { jsonLimit = '1mb' } = {}) {
  const log = createLogger(name);
  const metrics = createMetrics(name);
  const app = express();
  const healthChecks = [];

  app.disable('x-powered-by');
  app.set('trust proxy', true);
  app.use((req, res, next) => {
    req.id = req.headers['x-request-id'] || randomUUID();
    res.setHeader('x-request-id', req.id);
    const started = Date.now();
    res.on('finish', () => {
      if (req.path === '/metrics' || req.path === '/health') return;
      log.info('http', { method: req.method, path: req.originalUrl, status: res.statusCode, ms: Date.now() - started, requestId: req.id });
    });
    next();
  });
  app.use(metrics.middleware);
  app.get('/metrics', metrics.handler);
  app.use(express.json({ limit: jsonLimit }));
  app.use(express.urlencoded({ extended: false }));
  app.use(identity);

  app.get('/health', async (_req, res) => {
    const details = {};
    let healthy = true;
    for (const check of healthChecks) {
      try {
        await check.fn();
        details[check.name] = 'UP';
      } catch (error) {
        healthy = false;
        details[check.name] = `DOWN: ${error.message}`;
      }
    }
    res.status(healthy ? 200 : 503).json({ service: name, status: healthy ? 'UP' : 'DOWN', details });
  });

  /** Gắn 404 + error handler; gọi sau khi đã khai báo hết route. */
  const finalize = () => {
    app.use((req, _res, next) => next(new HttpError(404, `Không tìm thấy ${req.method} ${req.path}`, 'ROUTE_NOT_FOUND')));
    // eslint-disable-next-line no-unused-vars
    app.use((error, req, res, _next) => {
      if (error.type === 'entity.parse.failed') error = new HttpError(400, 'JSON không hợp lệ', 'INVALID_JSON');
      const status = error.status || 500;
      if (status >= 500) log.error('request failed', { requestId: req.id, path: req.originalUrl, error: error.message, stack: error.stack });
      res.status(status).json({
        error: status >= 500 && !error.status ? 'Lỗi hệ thống, vui lòng thử lại sau' : error.message,
        code: error.code || (status >= 500 ? 'INTERNAL_ERROR' : 'ERROR'),
        ...(error.details ? { details: error.details } : {}),
      });
    });
  };

  /** Chạy init (kết nối DB, migrate…) rồi mới mở cổng; thoát nếu init thất bại để Docker restart. */
  const start = async (port, init = async () => {}) => {
    try {
      await init();
      finalize();
      const server = app.listen(port, () => log.info(`${name} listening`, { port }));
      const shutdown = (signal) => {
        log.info('shutting down', { signal });
        server.close(() => process.exit(0));
        setTimeout(() => process.exit(0), 5000).unref();
      };
      process.on('SIGTERM', shutdown);
      process.on('SIGINT', shutdown);
      return server;
    } catch (error) {
      log.error('startup failed', { error: error.message, stack: error.stack });
      process.exit(1);
    }
  };

  return {
    app,
    log,
    metrics: metrics.registry,
    addHealthCheck: (checkName, fn) => healthChecks.push({ name: checkName, fn }),
    start,
  };
}

/** Thử lại một thao tác khởi động (DB/broker chưa sẵn sàng) với backoff cố định. */
async function retry(label, fn, { attempts = 30, delayMs = 2000, log } = {}) {
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      if (attempt === attempts) throw error;
      if (log) log.warn(`${label} not ready, retrying`, { attempt, error: error.message });
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  return undefined;
}

/** Gọi HTTP sang service khác với timeout; ném HttpError 503 khi service đích không phản hồi. */
async function callService(url, { method = 'GET', body, headers = {}, timeoutMs = 5000, serviceName = 'service' } = {}) {
  let response;
  try {
    response = await fetch(url, {
      method,
      headers: { 'content-type': 'application/json', ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    throw new HttpError(503, `${serviceName} tạm thời không phản hồi`, 'DEPENDENCY_UNAVAILABLE', { cause: error.message });
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new HttpError(response.status >= 500 ? 503 : response.status, data.error || `${serviceName} trả về lỗi ${response.status}`, data.code || 'DEPENDENCY_ERROR', data.details);
  }
  return data;
}

const internalHeaders = () => ({ 'x-internal-secret': process.env.INTERNAL_SECRET || '' });

module.exports = {
  createService,
  asyncHandler,
  requireUser,
  requireAdmin,
  requireInternal,
  retry,
  callService,
  internalHeaders,
};
