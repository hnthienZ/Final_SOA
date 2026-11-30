'use strict';

const { createClient } = require('redis');
const {
  createService,
  asyncHandler,
  requireAdmin,
  requireInternal,
  retry,
} = require('../../../shared/http');
const { createBus } = require('../../../shared/bus');
const { processOnce, withTransaction } = require('../../../shared/outbox');
const { badRequest, notFound, conflict } = require('../../../shared/errors');
const { pool, initDatabase, syncProductsFromCatalog, fallbackSku } = require('./db');

const { app, log, metrics, addHealthCheck, start } = createService('inventory-service');
const bus = createBus({ url: process.env.RABBIT_URL, log, metrics });
const stockOps = metrics.counter('fashion_inventory_operations_total', 'Số thao tác tồn kho theo loại');
const lowStockGauge = metrics.gauge('fashion_inventory_low_stock_skus', 'Số SKU sắp hết hoặc hết hàng');

const redis = process.env.REDIS_URL
  ? createClient({
      url: process.env.REDIS_URL,
      socket: { reconnectStrategy: (retries) => Math.min(retries * 400, 4000) },
    })
  : null;
if (redis) redis.on('error', (err) => log.warn('redis warning', { error: err.message }));

addHealthCheck('postgres', () => pool.query('SELECT 1'));
addHealthCheck('rabbitmq', async () => {
  if (!bus.isConnected()) throw new Error('RabbitMQ disconnected');
});
if (redis) addHealthCheck('redis', () => redis.ping());

const cacheKey = (productId) => `inv:product:${productId}`;

async function invalidateCache(productIds) {
  if (!redis?.isReady) return;
  const unique = [...new Set(productIds.map(String))];
  if (unique.length) await redis.del(unique.map(cacheKey)).catch(() => {});
}

async function refreshLowStockGauge() {
  try {
    const { rows } = await pool.query(
      'SELECT COUNT(*)::int AS cnt FROM stock WHERE active = true AND (quantity - reserved) <= threshold',
    );
    lowStockGauge.set({}, rows[0]?.cnt || 0);
  } catch {
    // ignore metric refresh errors
  }
}

function mapStockRow(row) {
  const available = Number(row.quantity) - Number(row.reserved);
  return {
    productId: row.product_id,
    productName: row.product_name,
    sku: row.sku,
    size: row.size,
    color: row.color,
    quantity: Number(row.quantity),
    reserved: Number(row.reserved),
    available,
    threshold: Number(row.threshold),
    inStock: available > 0,
    updatedAt: row.updated_at,
  };
}

function mapMovement(row) {
  return {
    id: Number(row.id),
    productId: row.product_id,
    productName: row.product_name,
    sku: row.sku,
    size: row.size,
    color: row.color,
    delta: Number(row.delta),
    quantityAfter: Number(row.quantity_after),
    reason: row.reason,
    reference: row.reference,
    note: row.note,
    actor: row.actor,
    createdAt: row.created_at,
  };
}

async function resolveProductMeta(productId, size, color) {
  try {
    const res = await fetch(`${process.env.PRODUCT_URL}/products/${encodeURIComponent(productId)}`, {
      signal: AbortSignal.timeout(3000),
    });
    if (res.ok) {
      const p = await res.json();
      const v = (p.variants || []).find((x) => x.size === size && x.color === color);
      return { productName: p.name || '', sku: v?.sku || fallbackSku(productId, size, color) };
    }
  } catch {
    // fallback if product-service temporarily unreachable
  }
  return { productName: '', sku: fallbackSku(productId, size, color) };
}

function validateStockItems(items) {
  if (!Array.isArray(items) || !items.length) throw badRequest('Danh sách biến thể (items) không được rỗng');
  return items.map((raw) => {
    const productId = String(raw?.productId || '').trim();
    const size = String(raw?.size || '').trim().toUpperCase();
    const color = String(raw?.color || '').trim();
    const quantity = Number(raw?.quantity);
    if (!productId || !size || !color || !Number.isInteger(quantity) || quantity < 1 || quantity > 100000) {
      throw badRequest('Mỗi dòng phải có productId, size, color và số lượng nguyên dương (1..100000)');
    }
    return {
      productId,
      size,
      color,
      quantity,
      sku: String(raw?.sku || ''),
      productName: String(raw?.productName || ''),
    };
  });
}

// Sắp xếp khóa theo thứ tự cố định trước khi SELECT FOR UPDATE để triệt tiêu deadlock
function sortItems(items) {
  return [...items].sort((a, b) =>
    `${a.productId}|${a.size}|${a.color}`.localeCompare(`${b.productId}|${b.size}|${b.color}`),
  );
}

// --- Public Endpoint (Redis Read-Through Cache) ---

app.get(
  '/inventory/:productId',
  asyncHandler(async (req, res) => {
    const productId = String(req.params.productId);
    if (redis?.isReady) {
      const cached = await redis.get(cacheKey(productId)).catch(() => null);
      if (cached) return res.json(JSON.parse(cached));
    }

    const { rows } = await pool.query(
      `SELECT product_id, product_name, sku, size, color, quantity, reserved, threshold, updated_at
       FROM stock
       WHERE product_id = $1 AND active = true
       ORDER BY size, color`,
      [productId],
    );
    const result = rows.map((r) => {
      const available = Number(r.quantity) - Number(r.reserved);
      return {
        sku: r.sku,
        size: r.size,
        color: r.color,
        quantity: Number(r.quantity),
        reserved: Number(r.reserved),
        available,
        inStock: available > 0,
      };
    });

    if (redis?.isReady) {
      await redis.set(cacheKey(productId), JSON.stringify(result), { EX: 45 }).catch(() => {});
    }
    return res.json(result);
  }),
);

// --- Internal Synchronous Order Reservation Endpoints ---

app.post(
  '/internal/reserve',
  requireInternal,
  asyncHandler(async (req, res) => {
    const orderId = String(req.body.orderId || '').trim();
    if (!orderId) throw badRequest('Thiếu orderId');
    const items = sortItems(validateStockItems(req.body.items));

    await withTransaction(pool, async (client) => {
      const existing = await client.query('SELECT status FROM stock_reservations WHERE order_id = $1 LIMIT 1', [
        orderId,
      ]);
      if (existing.rowCount) return; // Idempotent nếu Order gọi retry

      for (const item of items) {
        const { rows } = await client.query(
          `SELECT quantity, reserved, product_name FROM stock
           WHERE product_id = $1 AND size = $2 AND color = $3 AND active = true
           FOR UPDATE`,
          [item.productId, item.size, item.color],
        );
        if (!rows[0]) {
          throw conflict(`Biến thể ${item.size}/${item.color} chưa được khai báo tồn kho`, 'SKU_NOT_FOUND');
        }
        const available = Number(rows[0].quantity) - Number(rows[0].reserved);
        if (available < item.quantity) {
          const label = rows[0].product_name || item.productName || item.productId;
          throw conflict(
            `Sản phẩm "${label}" (${item.color} - ${item.size}) chỉ còn ${available} sản phẩm khả dụng`,
            'OUT_OF_STOCK',
            { productId: item.productId, size: item.size, color: item.color, available },
          );
        }

        await client.query(
          `UPDATE stock
           SET reserved = reserved + $4, updated_at = now()
           WHERE product_id = $1 AND size = $2 AND color = $3`,
          [item.productId, item.size, item.color, item.quantity],
        );
        await client.query(
          `INSERT INTO stock_reservations (order_id, product_id, size, color, quantity, status)
           VALUES ($1, $2, $3, $4, $5, 'RESERVED')`,
          [orderId, item.productId, item.size, item.color, item.quantity],
        );
      }
    });

    stockOps.inc({ operation: 'reserve' });
    await invalidateCache(items.map((x) => x.productId));
    await refreshLowStockGauge();
    res.status(201).json({ reserved: true, orderId });
  }),
);

app.post(
  '/internal/release',
  requireInternal,
  asyncHandler(async (req, res) => {
    const orderId = String(req.body.orderId || '').trim();
    if (!orderId) throw badRequest('Thiếu orderId');

    const touched = await withTransaction(pool, async (client) => {
      const { rows } = await client.query(
        'SELECT * FROM stock_reservations WHERE order_id = $1 FOR UPDATE',
        [orderId],
      );
      const ids = [];
      for (const r of rows) {
        if (r.status === 'RESERVED') {
          await client.query(
            `UPDATE stock
             SET reserved = GREATEST(0, reserved - $4), updated_at = now()
             WHERE product_id = $1 AND size = $2 AND color = $3`,
            [r.product_id, r.size, r.color, r.quantity],
          );
          await client.query(
            `UPDATE stock_reservations SET status = 'RELEASED', updated_at = now()
             WHERE order_id = $1 AND product_id = $2 AND size = $3 AND color = $4`,
            [orderId, r.product_id, r.size, r.color],
          );
          ids.push(r.product_id);
        }
      }
      return ids;
    });

    stockOps.inc({ operation: 'release_compensation' });
    await invalidateCache(touched);
    await refreshLowStockGauge();
    res.json({ released: true, orderId });
  }),
);

// --- Admin Warehouse Management Endpoints ---

app.get(
  '/admin/inventory/summary',
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const { rows } = await pool.query(
      `SELECT
         COUNT(*)::int AS sku_count,
         COALESCE(SUM(quantity), 0)::int AS total_units,
         COALESCE(SUM(reserved), 0)::int AS reserved_units,
         COUNT(*) FILTER (WHERE (quantity - reserved) > 0 AND (quantity - reserved) <= threshold)::int AS low_count,
         COUNT(*) FILTER (WHERE (quantity - reserved) <= 0)::int AS out_count
       FROM stock
       WHERE active = true`,
    );
    const s = rows[0];
    res.json({
      skuCount: s.sku_count,
      totalUnits: s.total_units,
      reservedUnits: s.reserved_units,
      lowCount: s.low_count,
      outCount: s.out_count,
    });
  }),
);

app.get(
  '/admin/inventory',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const search = String(req.query.search || '').trim();
    const status = String(req.query.status || 'all');
    const params = [];
    const clauses = ['active = true'];

    if (search) {
      params.push(`%${search}%`);
      clauses.push(`(product_name ILIKE $1 OR sku ILIKE $1 OR color ILIKE $1 OR product_id ILIKE $1)`);
    }
    if (status === 'low') clauses.push('(quantity - reserved) > 0 AND (quantity - reserved) <= threshold');
    else if (status === 'out') clauses.push('(quantity - reserved) <= 0');

    const { rows } = await pool.query(
      `SELECT * FROM stock
       WHERE ${clauses.join(' AND ')}
       ORDER BY (quantity - reserved) ASC, product_name ASC, size ASC, color ASC`,
      params,
    );
    res.json(rows.map(mapStockRow));
  }),
);

// Nhập kho (Stock Receipt)
app.post(
  '/admin/inventory/receipts',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const items = sortItems(validateStockItems(req.body.items));
    const note = String(req.body.note || 'Phiếu nhập kho').trim();
    const actor = req.user.email || `admin:${req.user.id}`;
    const reference = `RC-${Date.now().toString(36).toUpperCase()}`;

    const enriched = [];
    for (const item of items) {
      const meta = await resolveProductMeta(item.productId, item.size, item.color);
      enriched.push({ ...item, productName: item.productName || meta.productName, sku: item.sku || meta.sku });
    }

    await withTransaction(pool, async (client) => {
      for (const item of enriched) {
        const { rows } = await client.query(
          `INSERT INTO stock (product_id, size, color, sku, product_name, quantity, active, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, true, now())
           ON CONFLICT (product_id, size, color) DO UPDATE
             SET quantity = stock.quantity + EXCLUDED.quantity,
                 sku = CASE WHEN EXCLUDED.sku <> '' THEN EXCLUDED.sku ELSE stock.sku END,
                 product_name = CASE WHEN EXCLUDED.product_name <> '' THEN EXCLUDED.product_name ELSE stock.product_name END,
                 active = true,
                 updated_at = now()
           RETURNING quantity, sku, product_name`,
          [item.productId, item.size, item.color, item.sku, item.productName, item.quantity],
        );
        await client.query(
          `INSERT INTO inventory_movements
             (product_id, product_name, sku, size, color, delta, quantity_after, reason, reference, note, actor)
           VALUES ($1, $2, $3, $4, $5, $6, $7, 'RECEIPT', $8, $9, $10)`,
          [
            item.productId,
            rows[0].product_name,
            rows[0].sku,
            item.size,
            item.color,
            item.quantity,
            rows[0].quantity,
            reference,
            note,
            actor,
          ],
        );
      }
    });

    stockOps.inc({ operation: 'receipt' }, enriched.length);
    await invalidateCache(enriched.map((x) => x.productId));
    await refreshLowStockGauge();
    res.status(201).json({ received: enriched.length, reference });
  }),
);

// Xuất kho thủ công / hủy hàng lỗi (Stock Issue)
app.post(
  '/admin/inventory/issues',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const items = sortItems(validateStockItems(req.body.items));
    const note = String(req.body.note || 'Phiếu xuất kho').trim();
    const actor = req.user.email || `admin:${req.user.id}`;
    const reference = `IS-${Date.now().toString(36).toUpperCase()}`;

    await withTransaction(pool, async (client) => {
      for (const item of items) {
        const { rows } = await client.query(
          `SELECT quantity, reserved, sku, product_name FROM stock
           WHERE product_id = $1 AND size = $2 AND color = $3 AND active = true
           FOR UPDATE`,
          [item.productId, item.size, item.color],
        );
        if (!rows[0]) throw notFound(`Không tìm thấy SKU ${item.size}/${item.color}`);
        const available = Number(rows[0].quantity) - Number(rows[0].reserved);
        if (item.quantity > available) {
          throw conflict(
            `Không thể xuất ${item.quantity} sp cho ${rows[0].sku} vì chỉ còn ${available} sp khả dụng (đang giữ chỗ ${rows[0].reserved})`,
            'INSUFFICIENT_AVAILABLE_STOCK',
          );
        }
        const updated = await client.query(
          `UPDATE stock
           SET quantity = quantity - $4, updated_at = now()
           WHERE product_id = $1 AND size = $2 AND color = $3
           RETURNING quantity`,
          [item.productId, item.size, item.color, item.quantity],
        );
        await client.query(
          `INSERT INTO inventory_movements
             (product_id, product_name, sku, size, color, delta, quantity_after, reason, reference, note, actor)
           VALUES ($1, $2, $3, $4, $5, $6, $7, 'ISSUE', $8, $9, $10)`,
          [
            item.productId,
            rows[0].product_name,
            rows[0].sku,
            item.size,
            item.color,
            -item.quantity,
            updated.rows[0].quantity,
            reference,
            note,
            actor,
          ],
        );
      }
    });

    stockOps.inc({ operation: 'issue' }, items.length);
    await invalidateCache(items.map((x) => x.productId));
    await refreshLowStockGauge();
    res.status(201).json({ issued: items.length, reference });
  }),
);

app.put(
  '/admin/inventory/threshold',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const productId = String(req.body.productId || '').trim();
    const size = String(req.body.size || '').trim().toUpperCase();
    const color = String(req.body.color || '').trim();
    const threshold = Number(req.body.threshold);
    if (!productId || !size || !color || !Number.isInteger(threshold) || threshold < 0 || threshold > 10000) {
      throw badRequest('Ngưỡng cảnh báo phải là số nguyên từ 0 đến 10000');
    }
    const { rows } = await pool.query(
      `UPDATE stock SET threshold = $4, updated_at = now()
       WHERE product_id = $1 AND size = $2 AND color = $3
       RETURNING *`,
      [productId, size, color, threshold],
    );
    if (!rows[0]) throw notFound('Không tìm thấy biến thể trong kho');
    await refreshLowStockGauge();
    res.json(mapStockRow(rows[0]));
  }),
);

app.get(
  '/admin/inventory/movements',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const limit = Math.min(500, Math.max(1, Number(req.query.limit) || 200));
    const params = [limit];
    let where = '';
    if (req.query.productId) {
      params.push(String(req.query.productId));
      where = 'WHERE product_id = $2';
    }
    const { rows } = await pool.query(
      `SELECT * FROM inventory_movements ${where} ORDER BY created_at DESC, id DESC LIMIT $1`,
      params,
    );
    res.json(rows.map(mapMovement));
  }),
);

// --- RabbitMQ Asynchronous Event Consumers ---

async function handleOrderConfirmed(event) {
  const touched = [];
  await processOnce(pool, 'inventory.order_events', event.eventId, async (client) => {
    const reservations = await client.query(
      'SELECT * FROM stock_reservations WHERE order_id = $1 FOR UPDATE',
      [event.orderId],
    );

    if (reservations.rowCount) {
      for (const r of sortItems(reservations.rows.map((x) => ({ ...x, productId: x.product_id })))) {
        if (r.status !== 'RESERVED') continue;
        const updated = await client.query(
          `UPDATE stock
           SET quantity = quantity - $4,
               reserved = reserved - $4,
               updated_at = now()
           WHERE product_id = $1 AND size = $2 AND color = $3
           RETURNING quantity, sku, product_name`,
          [r.product_id, r.size, r.color, r.quantity],
        );
        await client.query(
          `UPDATE stock_reservations SET status = 'COMMITTED', updated_at = now()
           WHERE order_id = $1 AND product_id = $2 AND size = $3 AND color = $4`,
          [event.orderId, r.product_id, r.size, r.color],
        );
        if (updated.rows[0]) {
          await client.query(
            `INSERT INTO inventory_movements
               (product_id, product_name, sku, size, color, delta, quantity_after, reason, reference, note, actor)
             VALUES ($1, $2, $3, $4, $5, $6, $7, 'ORDER_COMMIT', $8, $9, $10)`,
            [
              r.product_id,
              updated.rows[0].product_name,
              updated.rows[0].sku,
              r.size,
              r.color,
              -r.quantity,
              updated.rows[0].quantity,
              event.orderCode || event.orderId,
              'Trừ kho thật khi đơn hàng được xác nhận',
              event.actor || 'system',
            ],
          );
        }
        touched.push(r.product_id);
      }
    }
  });

  if (touched.length) {
    stockOps.inc({ operation: 'order_commit' });
    await invalidateCache(touched);
    await refreshLowStockGauge();
  }
}

async function handleOrderCancelled(event) {
  const touched = [];
  await processOnce(pool, 'inventory.order_events', event.eventId, async (client) => {
    const reservations = await client.query(
      'SELECT * FROM stock_reservations WHERE order_id = $1 FOR UPDATE',
      [event.orderId],
    );

    for (const r of sortItems(reservations.rows.map((x) => ({ ...x, productId: x.product_id })))) {
      if (r.status === 'RESERVED') {
        // Đơn chưa duyệt: chỉ giải phóng số lượng đang giữ chỗ
        await client.query(
          `UPDATE stock
           SET reserved = GREATEST(0, reserved - $4), updated_at = now()
           WHERE product_id = $1 AND size = $2 AND color = $3`,
          [r.product_id, r.size, r.color, r.quantity],
        );
        await client.query(
          `UPDATE stock_reservations SET status = 'RELEASED', updated_at = now()
           WHERE order_id = $1 AND product_id = $2 AND size = $3 AND color = $4`,
          [event.orderId, r.product_id, r.size, r.color],
        );
        touched.push(r.product_id);
      } else if (r.status === 'COMMITTED') {
        // Đơn đã từng duyệt (đã trừ kho thật): hoàn trả lại số lượng vào kho thật
        const updated = await client.query(
          `UPDATE stock
           SET quantity = quantity + $4, updated_at = now()
           WHERE product_id = $1 AND size = $2 AND color = $3
           RETURNING quantity, sku, product_name`,
          [r.product_id, r.size, r.color, r.quantity],
        );
        await client.query(
          `UPDATE stock_reservations SET status = 'RELEASED', updated_at = now()
           WHERE order_id = $1 AND product_id = $2 AND size = $3 AND color = $4`,
          [event.orderId, r.product_id, r.size, r.color],
        );
        if (updated.rows[0]) {
          await client.query(
            `INSERT INTO inventory_movements
               (product_id, product_name, sku, size, color, delta, quantity_after, reason, reference, note, actor)
             VALUES ($1, $2, $3, $4, $5, $6, $7, 'ORDER_RETURN', $8, $9, $10)`,
            [
              r.product_id,
              updated.rows[0].product_name,
              updated.rows[0].sku,
              r.size,
              r.color,
              r.quantity,
              updated.rows[0].quantity,
              event.orderCode || event.orderId,
              `Hoàn kho do hủy đơn (${event.reason || 'Admin/Khách hủy'})`,
              event.actor || 'system',
            ],
          );
        }
        touched.push(r.product_id);
      }
    }
  });

  if (touched.length) {
    stockOps.inc({ operation: 'order_return' });
    await invalidateCache(touched);
    await refreshLowStockGauge();
  }
}

async function handleCatalogEvent(event) {
  if (event.event === 'catalog.product.upserted') {
    await processOnce(pool, 'inventory.catalog_events', event.eventId, async (client) => {
      const variants = event.variants || [];
      for (const v of variants) {
        await client.query(
          `INSERT INTO stock (product_id, size, color, sku, product_name, quantity, threshold, active)
           VALUES ($1, $2, $3, $4, $5, 0, 5, true)
           ON CONFLICT (product_id, size, color) DO UPDATE
             SET sku = EXCLUDED.sku, product_name = EXCLUDED.product_name, active = true, updated_at = now()`,
          [event.productId, v.size, v.color, v.sku || fallbackSku(event.productId, v.size, v.color), event.name || ''],
        );
      }
    });
    await invalidateCache([event.productId]);
    await refreshLowStockGauge();
  } else if (event.event === 'catalog.product.deleted') {
    await processOnce(pool, 'inventory.catalog_events', event.eventId, async (client) => {
      await client.query('UPDATE stock SET active = false, updated_at = now() WHERE product_id = $1', [
        event.productId,
      ]);
    });
    await invalidateCache([event.productId]);
    await refreshLowStockGauge();
  }
}

start(Number(process.env.PORT || 8003), async () => {
  await retry('inventory_db', initDatabase, { log });
  if (redis) await retry('redis', () => redis.connect(), { log });
  await retry('catalog_sync', () => syncProductsFromCatalog(process.env.PRODUCT_URL, log), { log });
  await refreshLowStockGauge();

  await bus.subscribe(
    'inventory.order_events',
    ['order.confirmed', 'order.cancelled'],
    async (event) => {
      if (event.event === 'order.confirmed') await handleOrderConfirmed(event);
      else if (event.event === 'order.cancelled') await handleOrderCancelled(event);
    },
  );
  await bus.subscribe(
    'inventory.catalog_events',
    ['catalog.product.upserted', 'catalog.product.deleted'],
    handleCatalogEvent,
  );
  await bus.connect();
});
