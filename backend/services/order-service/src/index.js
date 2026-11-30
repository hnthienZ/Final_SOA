'use strict';

const { randomUUID } = require('crypto');
const { createClient } = require('redis');
const {
  createService,
  asyncHandler,
  requireUser,
  requireAdmin,
  requireInternal,
  retry,
  callService,
  internalHeaders,
} = require('../../../shared/http');
const { createBus } = require('../../../shared/bus');
const { enqueueEvent, startOutboxDispatcher, processOnce, withTransaction } = require('../../../shared/outbox');
const { badRequest, notFound, conflict } = require('../../../shared/errors');
const { pool, initDatabase, generateOrderCode } = require('./db');
const { itemKey, computeTotals, hydrateCartItems } = require('./cart');

const { app, log, metrics, addHealthCheck, start } = createService('order-service');
const bus = createBus({ url: process.env.RABBIT_URL, log, metrics });
const ordersCreatedCounter = metrics.counter('fashion_orders_created_total', 'Số đơn hàng được tạo theo phương thức');
const orderTransitionsCounter = metrics.counter('fashion_order_transitions_total', 'Số lần chuyển trạng thái đơn hàng');

const redis = createClient({
  url: process.env.REDIS_URL,
  socket: { reconnectStrategy: (retries) => Math.min(retries * 400, 4000) },
});
redis.on('error', (err) => log.warn('redis warning', { error: err.message }));

addHealthCheck('postgres', () => pool.query('SELECT 1'));
addHealthCheck('redis', () => redis.ping());
addHealthCheck('rabbitmq', async () => {
  if (!bus.isConnected()) throw new Error('RabbitMQ disconnected');
});

const cartKey = (userId) => `cart:${userId}`;

const VALID_TRANSITIONS = {
  PENDING: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['SHIPPING', 'CANCELLED'],
  SHIPPING: ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
};

const EVENT_BY_STATUS = {
  CONFIRMED: 'order.confirmed',
  SHIPPING: 'order.shipping',
  COMPLETED: 'order.completed',
  CANCELLED: 'order.cancelled',
};

function mapOrderItem(item) {
  const unitPrice = Number(item.unitPrice ?? item.unit_price ?? item.price ?? 0);
  const quantity = Number(item.quantity || 1);
  return {
    productId: String(item.productId || item.product_id),
    productName: item.productName || item.product_name || item.name || '',
    image: item.image || '',
    sku: item.sku || '',
    size: item.size,
    color: item.color,
    unitPrice,
    price: unitPrice,
    quantity,
    lineTotal: Number(item.lineTotal ?? item.line_total ?? unitPrice * quantity),
  };
}

function mapOrder(row, history) {
  const rawItems = Array.isArray(row.items) ? row.items : [];
  return {
    id: row.id,
    code: row.code,
    userId: row.user_id,
    userEmail: row.user_email,
    customerName: row.customer_name,
    phone: row.phone,
    shippingAddress: row.shipping_address,
    status: row.status,
    paymentMethod: row.payment_method,
    paymentStatus: row.payment_status,
    subtotal: Number(row.subtotal),
    shippingFee: Number(row.shipping_fee),
    total: Number(row.total),
    note: row.note || '',
    cancelReason: row.cancel_reason || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    items: rawItems.map(mapOrderItem),
    ...(history
      ? {
          history: history.map((h) => ({
            fromStatus: h.from_status,
            toStatus: h.to_status,
            actor: h.actor,
            note: h.note,
            createdAt: h.created_at,
          })),
        }
      : {}),
  };
}

function buildOrderEventPayload(order, extra = {}) {
  const mapped = mapOrder(order);
  return {
    orderId: mapped.id,
    orderCode: mapped.code,
    userId: mapped.userId,
    userEmail: mapped.userEmail,
    customerName: mapped.customerName,
    phone: mapped.phone,
    shippingAddress: mapped.shippingAddress,
    paymentMethod: mapped.paymentMethod,
    paymentStatus: mapped.paymentStatus,
    subtotal: mapped.subtotal,
    shippingFee: mapped.shippingFee,
    total: mapped.total,
    items: mapped.items,
    ...extra,
  };
}

async function readRawCart(userId) {
  const raw = await redis.get(cartKey(userId));
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    await redis.del(cartKey(userId));
    return [];
  }
}

async function saveRawCart(userId, items) {
  const compact = items.map((x) => ({
    productId: x.productId,
    size: x.size,
    color: x.color,
    quantity: x.quantity,
  }));
  if (!compact.length) await redis.del(cartKey(userId));
  else await redis.set(cartKey(userId), JSON.stringify(compact), { EX: 60 * 60 * 24 * 14 });
}

// --- Redis Cart Endpoints ---

app.get(
  '/cart',
  requireUser,
  asyncHandler(async (req, res) => {
    const raw = await readRawCart(req.user.id);
    const items = await hydrateCartItems(raw, { strict: false });
    await saveRawCart(req.user.id, items);
    res.json(computeTotals(items));
  }),
);

app.post(
  '/cart/items',
  requireUser,
  asyncHandler(async (req, res) => {
    const productId = String(req.body.productId || '').trim();
    const size = String(req.body.size || '').trim().toUpperCase();
    const color = String(req.body.color || '').trim();
    const addQty = Number(req.body.quantity ?? 1);
    if (!productId || !size || !color || !Number.isInteger(addQty) || addQty < 1 || addQty > 99) {
      throw badRequest('Vui lòng chọn biến thể và số lượng hợp lệ (1..99)');
    }

    const current = await readRawCart(req.user.id);
    const existingIdx = current.findIndex(
      (x) => x.productId === productId && x.size === size && x.color.toLowerCase() === color.toLowerCase(),
    );
    if (existingIdx >= 0) current[existingIdx].quantity += addQty;
    else current.push({ productId, size, color, quantity: addQty });

    const items = await hydrateCartItems(current, { strict: true });
    await saveRawCart(req.user.id, items);
    res.json(computeTotals(items));
  }),
);

app.put(
  '/cart/items',
  requireUser,
  asyncHandler(async (req, res) => {
    const productId = String(req.body.productId || '').trim();
    const size = String(req.body.size || '').trim().toUpperCase();
    const color = String(req.body.color || '').trim();
    const quantity = Number(req.body.quantity);
    if (!productId || !size || !color || !Number.isInteger(quantity) || quantity < 0 || quantity > 99) {
      throw badRequest('Số lượng cập nhật không hợp lệ');
    }

    let current = await readRawCart(req.user.id);
    current = current.filter(
      (x) => !(x.productId === productId && x.size === size && x.color.toLowerCase() === color.toLowerCase()),
    );
    if (quantity > 0) current.push({ productId, size, color, quantity });

    const items = current.length ? await hydrateCartItems(current, { strict: true }) : [];
    await saveRawCart(req.user.id, items);
    res.json(computeTotals(items));
  }),
);

app.delete(
  '/cart/items/:key',
  requireUser,
  asyncHandler(async (req, res) => {
    const target = decodeURIComponent(String(req.params.key || ''));
    const current = await readRawCart(req.user.id);
    const filtered = current.filter(
      (x) => itemKey(x.productId, x.size, x.color).toLowerCase() !== target.toLowerCase(),
    );
    const items = filtered.length ? await hydrateCartItems(filtered, { strict: false }) : [];
    await saveRawCart(req.user.id, items);
    res.json(computeTotals(items));
  }),
);

app.delete(
  '/cart',
  requireUser,
  asyncHandler(async (req, res) => {
    await redis.del(cartKey(req.user.id));
    res.json(computeTotals([]));
  }),
);

// --- Customer Order Endpoints ---

app.post(
  '/orders',
  requireUser,
  asyncHandler(async (req, res) => {
    const paymentMethod = String(req.body.paymentMethod || 'COD').toUpperCase();
    if (!['COD', 'VNPAY'].includes(paymentMethod)) {
      throw badRequest('Phương thức thanh toán phải là COD hoặc VNPAY');
    }

    const shipping = req.body.shipping || {};
    const recipient = String(shipping.recipient || req.user.name || '').trim();
    const phone = String(shipping.phone || '').trim();
    const line = String(shipping.line || req.body.shippingAddress || '').trim();
    const note = String(req.body.note || '').trim();

    if (!recipient || !phone || !line) {
      throw badRequest('Vui lòng nhập đầy đủ họ tên người nhận, số điện thoại và địa chỉ giao hàng');
    }

    const usedDirectItems = Array.isArray(req.body.items) && req.body.items.length > 0;
    const rawItems = usedDirectItems ? req.body.items : await readRawCart(req.user.id);
    const hydrated = await hydrateCartItems(rawItems, { strict: true });
    const totals = computeTotals(hydrated);

    const orderId = randomUUID();
    const orderCode = generateOrderCode();
    const orderItems = hydrated.map((x) => ({
      productId: x.productId,
      productName: x.productName,
      image: x.image,
      sku: x.sku,
      size: x.size,
      color: x.color,
      unitPrice: x.price,
      quantity: x.quantity,
      lineTotal: x.lineTotal,
    }));

    // Bước 1 (Đồng bộ REST): Giữ chỗ tồn kho bên Inventory Service
    await callService(`${process.env.INVENTORY_URL}/internal/reserve`, {
      method: 'POST',
      headers: internalHeaders(),
      body: { orderId, items: orderItems },
      serviceName: 'Inventory Service',
    });

    // Bước 2: Lưu đơn hàng + lịch sử + transactional outbox trong 1 DB transaction
    let createdOrder;
    try {
      createdOrder = await withTransaction(pool, async (client) => {
        const { rows } = await client.query(
          `INSERT INTO orders
             (id, code, user_id, user_email, customer_name, phone, shipping_address,
              status, payment_method, payment_status, subtotal, shipping_fee, total, note, items)
           VALUES ($1, $2, $3, $4, $5, $6, $7, 'PENDING', $8, 'UNPAID', $9, $10, $11, $12, $13)
           RETURNING *`,
          [
            orderId,
            orderCode,
            req.user.id,
            req.user.email,
            recipient,
            phone,
            line,
            paymentMethod,
            totals.subtotal,
            totals.shippingFee,
            totals.total,
            note,
            JSON.stringify(orderItems),
          ],
        );

        for (const item of orderItems) {
          await client.query(
            `INSERT INTO order_items
               (order_id, product_id, product_name, image, sku, size, color, unit_price, quantity, line_total)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
            [
              orderId,
              item.productId,
              item.productName,
              item.image,
              item.sku,
              item.size,
              item.color,
              item.unitPrice,
              item.quantity,
              item.lineTotal,
            ],
          );
        }

        await client.query(
          `INSERT INTO order_status_history (order_id, from_status, to_status, actor, note)
           VALUES ($1, NULL, 'PENDING', $2, $3)`,
          [orderId, req.user.email, 'Khách hàng đặt đơn mới'],
        );

        await enqueueEvent(client, 'order.created', buildOrderEventPayload(rows[0], { actor: req.user.email }));
        return rows[0];
      });
    } catch (error) {
      // Bù trừ Saga: Giải phóng giữ chỗ nếu ghi đơn hàng thất bại
      await callService(`${process.env.INVENTORY_URL}/internal/release`, {
        method: 'POST',
        headers: internalHeaders(),
        body: { orderId },
        serviceName: 'Inventory Service',
      }).catch((err) => log.error('compensation release failed', { orderId, error: err.message }));
      throw error;
    }

    if (!usedDirectItems) {
      await redis.del(cartKey(req.user.id)).catch(() => {});
    }

    ordersCreatedCounter.inc({ payment_method: paymentMethod });
    const history = [
      {
        from_status: null,
        to_status: 'PENDING',
        actor: req.user.email,
        note: 'Khách hàng đặt đơn mới',
        created_at: createdOrder.created_at,
      },
    ];
    res.status(201).json(mapOrder(createdOrder, history));
  }),
);

app.get(
  '/orders',
  requireUser,
  asyncHandler(async (req, res) => {
    const { rows } = await pool.query('SELECT * FROM orders WHERE user_id = $1 ORDER BY created_at DESC', [
      req.user.id,
    ]);
    res.json(rows.map((r) => mapOrder(r)));
  }),
);

app.get(
  '/orders/:id',
  requireUser,
  asyncHandler(async (req, res) => {
    const { rows } = await pool.query('SELECT * FROM orders WHERE id::text = $1 OR code = $1', [req.params.id]);
    const order = rows[0];
    if (!order || (req.user.role !== 'ADMIN' && String(order.user_id) !== req.user.id)) {
      throw notFound('Không tìm thấy đơn hàng');
    }
    const hist = await pool.query('SELECT * FROM order_status_history WHERE order_id = $1 ORDER BY id ASC', [
      order.id,
    ]);
    res.json(mapOrder(order, hist.rows));
  }),
);

async function transitionOrder(orderId, targetStatus, { actor, note = '', ownerId = null } = {}) {
  const result = await withTransaction(pool, async (client) => {
    const { rows } = await client.query('SELECT * FROM orders WHERE id = $1 FOR UPDATE', [orderId]);
    const order = rows[0];
    if (!order || (ownerId && String(order.user_id) !== String(ownerId))) {
      throw notFound('Không tìm thấy đơn hàng');
    }
    if (ownerId && order.status !== 'PENDING') {
      throw conflict('Chỉ có thể hủy đơn hàng khi đang ở trạng thái Chờ xác nhận', 'CANNOT_CANCEL');
    }
    const allowed = VALID_TRANSITIONS[order.status] || [];
    if (!allowed.includes(targetStatus)) {
      throw conflict(`Không thể chuyển đơn từ ${order.status} sang ${targetStatus}`, 'INVALID_TRANSITION');
    }

    let nextPaymentStatus = order.payment_status;
    if (targetStatus === 'COMPLETED' && order.payment_method === 'COD') {
      nextPaymentStatus = 'PAID';
    }

    const updated = await client.query(
      `UPDATE orders
       SET status = $1,
           payment_status = $2,
           cancel_reason = CASE WHEN $1 = 'CANCELLED' THEN $3 ELSE cancel_reason END,
           updated_at = now()
       WHERE id = $4
       RETURNING *`,
      [targetStatus, nextPaymentStatus, note, order.id],
    );

    await client.query(
      `INSERT INTO order_status_history (order_id, from_status, to_status, actor, note)
       VALUES ($1, $2, $3, $4, $5)`,
      [order.id, order.status, targetStatus, actor, note],
    );

    const routingKey = EVENT_BY_STATUS[targetStatus];
    if (routingKey) {
      await enqueueEvent(
        client,
        routingKey,
        buildOrderEventPayload(updated.rows[0], {
          previousStatus: order.status,
          actor,
          reason: targetStatus === 'CANCELLED' ? note || 'Đơn hàng bị hủy' : null,
        }),
      );
    }

    const hist = await client.query('SELECT * FROM order_status_history WHERE order_id = $1 ORDER BY id ASC', [
      order.id,
    ]);
    return { order: updated.rows[0], history: hist.rows, from: order.status };
  });

  orderTransitionsCounter.inc({ from: result.from, to: targetStatus });
  return mapOrder(result.order, result.history);
}

app.post(
  '/orders/:id/cancel',
  requireUser,
  asyncHandler(async (req, res) => {
    const reason = String(req.body.reason || 'Khách hàng yêu cầu hủy đơn').trim();
    const updated = await transitionOrder(req.params.id, 'CANCELLED', {
      actor: req.user.email,
      note: reason,
      ownerId: req.user.id,
    });
    res.json(updated);
  }),
);

// --- Admin Order & Revenue Reporting Endpoints ---

app.get(
  '/admin/orders',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const status = String(req.query.status || '').trim().toUpperCase();
    const search = String(req.query.search || '').trim();
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const params = [];
    const clauses = [];

    if (status && status !== 'ALL') {
      params.push(status);
      clauses.push(`status = $${params.length}`);
    }
    if (search) {
      params.push(`%${search}%`);
      clauses.push(
        `(code ILIKE $${params.length} OR user_email ILIKE $${params.length} OR customer_name ILIKE $${params.length} OR phone ILIKE $${params.length})`,
      );
    }

    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const countRes = await pool.query(`SELECT COUNT(*)::int AS cnt FROM orders ${where}`, params);
    const total = countRes.rows[0].cnt;

    const listParams = [...params, limit, (page - 1) * limit];
    const { rows } = await pool.query(
      `SELECT * FROM orders ${where}
       ORDER BY created_at DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      listParams,
    );

    res.json({
      items: rows.map((r) => mapOrder(r)),
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
    });
  }),
);

app.get(
  '/admin/orders/:id',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const { rows } = await pool.query('SELECT * FROM orders WHERE id::text = $1 OR code = $1', [req.params.id]);
    if (!rows[0]) throw notFound('Không tìm thấy đơn hàng');
    const hist = await pool.query('SELECT * FROM order_status_history WHERE order_id = $1 ORDER BY id ASC', [
      rows[0].id,
    ]);
    res.json(mapOrder(rows[0], hist.rows));
  }),
);

const adminStatusHandler = asyncHandler(async (req, res) => {
  const status = String(req.body.status || '').trim().toUpperCase();
  const note = String(req.body.note || '').trim();
  if (!['CONFIRMED', 'SHIPPING', 'COMPLETED', 'CANCELLED'].includes(status)) {
    throw badRequest('Trạng thái cập nhật không hợp lệ');
  }
  const updated = await transitionOrder(req.params.id, status, {
    actor: req.user.email || `admin:${req.user.id}`,
    note: note || `Quản trị viên chuyển trạng thái sang ${status}`,
  });
  res.json(updated);
});

app.patch('/admin/orders/:id/status', requireAdmin, adminStatusHandler);
app.put('/admin/orders/:id/status', requireAdmin, adminStatusHandler);

app.get(
  '/admin/reports/summary',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const days = Math.min(365, Math.max(1, Number(req.query.days) || 30));

    const [totalsRes, byDayRes, statusRes, methodsRes, topProductsRes] = await Promise.all([
      pool.query(
        `SELECT
           COUNT(*)::int AS orders,
           COALESCE(SUM(total) FILTER (WHERE status <> 'CANCELLED' AND (payment_status = 'PAID' OR status = 'COMPLETED')), 0)::numeric AS revenue,
           COUNT(*) FILTER (WHERE status = 'PENDING')::int AS pending,
           COUNT(*) FILTER (WHERE status = 'CONFIRMED')::int AS confirmed,
           COUNT(*) FILTER (WHERE status = 'SHIPPING')::int AS shipping,
           COUNT(*) FILTER (WHERE status = 'COMPLETED')::int AS completed,
           COUNT(*) FILTER (WHERE status = 'CANCELLED')::int AS cancelled,
           COUNT(*) FILTER (WHERE status <> 'CANCELLED' AND (payment_status = 'PAID' OR status = 'COMPLETED'))::int AS revenue_orders
         FROM orders
         WHERE created_at >= now() - ($1 || ' days')::interval`,
        [days],
      ),
      pool.query(
        `WITH series AS (
           SELECT generate_series(
             (current_date - ($1::int - 1)),
             current_date,
             interval '1 day'
           )::date AS day
         )
         SELECT
           to_char(s.day, 'YYYY-MM-DD') AS date,
           COALESCE(SUM(o.total) FILTER (WHERE o.status <> 'CANCELLED' AND (o.payment_status = 'PAID' OR o.status = 'COMPLETED')), 0)::numeric AS revenue,
           COUNT(o.id) FILTER (WHERE o.status <> 'CANCELLED')::int AS orders
         FROM series s
         LEFT JOIN orders o ON (o.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date = s.day
         GROUP BY s.day
         ORDER BY s.day ASC`,
        [days],
      ),
      pool.query(
        `SELECT status, COUNT(*)::int AS count
         FROM orders
         WHERE created_at >= now() - ($1 || ' days')::interval
         GROUP BY status`,
        [days],
      ),
      pool.query(
        `SELECT
           payment_method AS method,
           COUNT(*)::int AS count,
           COALESCE(SUM(total) FILTER (WHERE status <> 'CANCELLED' AND (payment_status = 'PAID' OR status = 'COMPLETED')), 0)::numeric AS revenue
         FROM orders
         WHERE created_at >= now() - ($1 || ' days')::interval
         GROUP BY payment_method`,
        [days],
      ),
      pool.query(
        `SELECT
           oi.product_id,
           MAX(oi.product_name) AS product_name,
           MAX(oi.image) AS image,
           SUM(oi.quantity)::int AS quantity,
           SUM(oi.line_total)::numeric AS revenue
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id
         WHERE o.status <> 'CANCELLED'
           AND o.created_at >= now() - ($1 || ' days')::interval
         GROUP BY oi.product_id
         ORDER BY revenue DESC, quantity DESC
         LIMIT 8`,
        [days],
      ),
    ]);

    const t = totalsRes.rows[0];
    const revenue = Number(t.revenue || 0);
    const revenueOrders = Number(t.revenue_orders || 0);

    res.json({
      totals: {
        orders: t.orders,
        revenue,
        avgOrderValue: revenueOrders > 0 ? Math.round(revenue / revenueOrders) : 0,
        pending: t.pending,
        confirmed: t.confirmed,
        shipping: t.shipping,
        completed: t.completed,
        cancelled: t.cancelled,
      },
      revenueByDay: byDayRes.rows.map((r) => ({
        date: r.date,
        revenue: Number(r.revenue),
        orders: r.orders,
      })),
      statusBreakdown: statusRes.rows,
      paymentMethods: methodsRes.rows.map((r) => ({
        method: r.method,
        count: r.count,
        revenue: Number(r.revenue),
      })),
      topProducts: topProductsRes.rows.map((r) => ({
        productId: r.product_id,
        productName: r.product_name,
        image: r.image,
        quantity: r.quantity,
        revenue: Number(r.revenue),
      })),
    });
  }),
);

// --- Internal Endpoint for Payment Service ---

app.get(
  '/internal/orders/:id',
  requireInternal,
  asyncHandler(async (req, res) => {
    const { rows } = await pool.query('SELECT * FROM orders WHERE id::text = $1 OR code = $1', [req.params.id]);
    if (!rows[0]) throw notFound('Không tìm thấy đơn hàng');
    res.json(mapOrder(rows[0]));
  }),
);

// --- RabbitMQ Consumers (Payment Events) ---

async function handlePaymentEvent(event) {
  await processOnce(pool, 'order.payment_events', event.eventId, async (client) => {
    const { rows } = await client.query('SELECT * FROM orders WHERE id = $1 FOR UPDATE', [event.orderId]);
    const order = rows[0];
    if (!order) return;

    if (event.event === 'payment.success') {
      const autoConfirm = order.status === 'PENDING';
      const nextStatus = autoConfirm ? 'CONFIRMED' : order.status;
      const updated = await client.query(
        `UPDATE orders
         SET payment_status = 'PAID',
             status = $1,
             updated_at = now()
         WHERE id = $2
         RETURNING *`,
        [nextStatus, order.id],
      );

      if (autoConfirm) {
        await client.query(
          `INSERT INTO order_status_history (order_id, from_status, to_status, actor, note)
           VALUES ($1, 'PENDING', 'CONFIRMED', 'system:vnpay', $2)`,
          [order.id, `Tự động xác nhận sau khi thanh toán VNPay (${event.transactionNo || event.txnRef})`],
        );
        await enqueueEvent(
          client,
          'order.confirmed',
          buildOrderEventPayload(updated.rows[0], {
            previousStatus: 'PENDING',
            actor: 'system:vnpay',
          }),
        );
        orderTransitionsCounter.inc({ from: 'PENDING', to: 'CONFIRMED' });
      }
    } else if (event.event === 'payment.failed') {
      if (order.payment_status === 'UNPAID') {
        await client.query(`UPDATE orders SET payment_status = 'FAILED', updated_at = now() WHERE id = $1`, [order.id]);
      }
    } else if (event.event === 'payment.refunded') {
      await client.query(`UPDATE orders SET payment_status = 'REFUNDED', updated_at = now() WHERE id = $1`, [
        order.id,
      ]);
    }
  });
}

// Tự động giải phóng đơn VNPay treo quá thời hạn chưa thanh toán
function startUnpaidOrderSweeper() {
  const timeoutMinutes = Number(process.env.PAYMENT_TIMEOUT_MINUTES || 30);
  const timer = setInterval(async () => {
    try {
      const { rows } = await pool.query(
        `SELECT id FROM orders
         WHERE status = 'PENDING'
           AND payment_method = 'VNPAY'
           AND payment_status IN ('UNPAID', 'FAILED')
           AND created_at < now() - ($1 || ' minutes')::interval
         LIMIT 20`,
        [timeoutMinutes],
      );
      for (const row of rows) {
        await transitionOrder(row.id, 'CANCELLED', {
          actor: 'system:timeout',
          note: `Tự động hủy do quá ${timeoutMinutes} phút chưa hoàn tất thanh toán VNPay`,
        }).catch(() => {});
      }
    } catch (error) {
      log.warn('unpaid order sweeper error', { error: error.message });
    }
  }, 60 * 1000);
  timer.unref();
}

start(Number(process.env.PORT || 8004), async () => {
  await retry('order_db', initDatabase, { log });
  await retry('redis', () => redis.connect(), { log });
  await bus.subscribe(
    'order.payment_events',
    ['payment.success', 'payment.failed', 'payment.refunded'],
    handlePaymentEvent,
  );
  await bus.connect();
  startOutboxDispatcher({ pool, bus, log });
  startUnpaidOrderSweeper();
});
