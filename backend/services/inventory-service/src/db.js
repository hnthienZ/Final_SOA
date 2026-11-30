'use strict';

const { Pool } = require('pg');
const { OUTBOX_DDL } = require('../../../shared/outbox');

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

const SCHEMA_SQL = `
  ${OUTBOX_DDL}

  CREATE TABLE IF NOT EXISTS stock (
    product_id   TEXT NOT NULL,
    size         TEXT NOT NULL,
    color        TEXT NOT NULL,
    sku          TEXT NOT NULL DEFAULT '',
    product_name TEXT NOT NULL DEFAULT '',
    quantity     INT NOT NULL DEFAULT 0 CHECK (quantity >= 0),
    reserved     INT NOT NULL DEFAULT 0 CHECK (reserved >= 0 AND reserved <= quantity),
    threshold    INT NOT NULL DEFAULT 5 CHECK (threshold >= 0),
    active       BOOLEAN NOT NULL DEFAULT true,
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (product_id, size, color)
  );

  ALTER TABLE stock ADD COLUMN IF NOT EXISTS sku TEXT NOT NULL DEFAULT '';
  ALTER TABLE stock ADD COLUMN IF NOT EXISTS product_name TEXT NOT NULL DEFAULT '';
  ALTER TABLE stock ADD COLUMN IF NOT EXISTS threshold INT NOT NULL DEFAULT 5;
  ALTER TABLE stock ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT true;
  ALTER TABLE stock ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

  CREATE TABLE IF NOT EXISTS stock_reservations (
    order_id   TEXT NOT NULL,
    product_id TEXT NOT NULL,
    size       TEXT NOT NULL,
    color      TEXT NOT NULL,
    quantity   INT NOT NULL CHECK (quantity > 0),
    status     TEXT NOT NULL CHECK (status IN ('RESERVED', 'COMMITTED', 'RELEASED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (order_id, product_id, size, color)
  );

  CREATE TABLE IF NOT EXISTS inventory_movements (
    id             BIGSERIAL PRIMARY KEY,
    product_id     TEXT NOT NULL,
    product_name   TEXT NOT NULL DEFAULT '',
    sku            TEXT NOT NULL DEFAULT '',
    size           TEXT NOT NULL,
    color          TEXT NOT NULL,
    delta          INT NOT NULL,
    quantity_after INT NOT NULL,
    reason         TEXT NOT NULL,
    reference      TEXT NOT NULL DEFAULT '',
    note           TEXT NOT NULL DEFAULT '',
    actor          TEXT NOT NULL DEFAULT '',
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  ALTER TABLE inventory_movements ADD COLUMN IF NOT EXISTS product_name TEXT NOT NULL DEFAULT '';
  ALTER TABLE inventory_movements ADD COLUMN IF NOT EXISTS sku TEXT NOT NULL DEFAULT '';
  ALTER TABLE inventory_movements ADD COLUMN IF NOT EXISTS reference TEXT NOT NULL DEFAULT '';
  ALTER TABLE inventory_movements ADD COLUMN IF NOT EXISTS note TEXT NOT NULL DEFAULT '';
  ALTER TABLE inventory_movements ADD COLUMN IF NOT EXISTS actor TEXT NOT NULL DEFAULT '';
  DO $$
  BEGIN
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_name = 'inventory_movements' AND column_name = 'actor_id'
    ) THEN
      UPDATE inventory_movements SET actor = actor_id WHERE actor = '' AND actor_id <> '';
    END IF;
  END $$;
`;

function fallbackSku(productId, size, color) {
  const cleanColor = String(color || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, 6);
  return `SKU-${String(productId).slice(-5).toUpperCase()}-${String(size).toUpperCase()}-${cleanColor || 'STD'}`;
}

async function initDatabase() {
  await pool.query(SCHEMA_SQL);
}

async function syncProductsFromCatalog(productUrl, log) {
  const res = await fetch(`${productUrl}/internal/products`, { signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error(`Product service status ${res.status}`);
  const products = await res.json();

  for (const product of products) {
    const productId = String(product._id);
    for (const variant of product.variants || []) {
      const sku = variant.sku || fallbackSku(productId, variant.size, variant.color);
      const inserted = await pool.query(
        `INSERT INTO stock (product_id, size, color, sku, product_name, quantity, threshold, active)
         VALUES ($1, $2, $3, $4, $5, 15, 5, true)
         ON CONFLICT (product_id, size, color) DO UPDATE
           SET sku = EXCLUDED.sku,
               product_name = EXCLUDED.product_name,
               active = true
         RETURNING (xmax = 0) AS is_new, quantity`,
        [productId, variant.size, variant.color, sku, product.name],
      );
      if (inserted.rows[0]?.is_new) {
        await pool.query(
          `INSERT INTO inventory_movements
             (product_id, product_name, sku, size, color, delta, quantity_after, reason, reference, note, actor)
           VALUES ($1, $2, $3, $4, $5, $6, $6, 'RECEIPT', 'SEED', 'Tồn kho khởi tạo hệ thống', 'system')`,
          [productId, product.name, sku, variant.size, variant.color, inserted.rows[0].quantity],
        );
      }
    }
  }
  log.info('synced catalog variants into inventory', { products: products.length });
}

module.exports = { pool, initDatabase, syncProductsFromCatalog, fallbackSku };
