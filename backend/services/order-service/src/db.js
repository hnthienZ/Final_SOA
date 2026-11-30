'use strict';

const { Pool } = require('pg');
const { OUTBOX_DDL } = require('../../../shared/outbox');

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

const SCHEMA_SQL = `
  ${OUTBOX_DDL}

  CREATE TABLE IF NOT EXISTS orders (
    id               UUID PRIMARY KEY,
    code             TEXT UNIQUE NOT NULL,
    user_id          TEXT NOT NULL,
    user_email       TEXT NOT NULL,
    customer_name    TEXT NOT NULL DEFAULT '',
    phone            TEXT NOT NULL DEFAULT '',
    shipping_address TEXT NOT NULL DEFAULT '',
    status           TEXT NOT NULL DEFAULT 'PENDING'
                     CHECK (status IN ('PENDING', 'CONFIRMED', 'SHIPPING', 'COMPLETED', 'CANCELLED')),
    payment_method   TEXT NOT NULL DEFAULT 'COD'
                     CHECK (payment_method IN ('COD', 'VNPAY')),
    payment_status   TEXT NOT NULL DEFAULT 'UNPAID'
                     CHECK (payment_status IN ('UNPAID', 'PAID', 'FAILED', 'REFUNDED')),
    subtotal         NUMERIC(14, 0) NOT NULL DEFAULT 0,
    shipping_fee     NUMERIC(14, 0) NOT NULL DEFAULT 0,
    total            NUMERIC(14, 0) NOT NULL DEFAULT 0,
    note             TEXT NOT NULL DEFAULT '',
    cancel_reason    TEXT NOT NULL DEFAULT '',
    items            JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_status_check;
  ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_payment_method_check;
  ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_payment_status_check;

  ALTER TABLE orders ADD COLUMN IF NOT EXISTS code TEXT;
  ALTER TABLE orders ADD COLUMN IF NOT EXISTS customer_name TEXT NOT NULL DEFAULT '';
  ALTER TABLE orders ADD COLUMN IF NOT EXISTS phone TEXT NOT NULL DEFAULT '';
  ALTER TABLE orders ADD COLUMN IF NOT EXISTS shipping_address TEXT NOT NULL DEFAULT '';
  ALTER TABLE orders ADD COLUMN IF NOT EXISTS subtotal NUMERIC(14, 0) NOT NULL DEFAULT 0;
  ALTER TABLE orders ADD COLUMN IF NOT EXISTS shipping_fee NUMERIC(14, 0) NOT NULL DEFAULT 0;
  ALTER TABLE orders ADD COLUMN IF NOT EXISTS note TEXT NOT NULL DEFAULT '';
  ALTER TABLE orders ADD COLUMN IF NOT EXISTS cancel_reason TEXT NOT NULL DEFAULT '';
  ALTER TABLE orders ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

  UPDATE orders SET payment_method = 'VNPAY' WHERE payment_method = 'ONLINE';
  UPDATE orders SET code = 'ATL-' || UPPER(SUBSTRING(id::text FROM 1 FOR 8)) WHERE code IS NULL OR code = '';
  UPDATE orders SET subtotal = total WHERE subtotal = 0 AND total > 0;

  ALTER TABLE orders ALTER COLUMN code SET NOT NULL;
  ALTER TABLE orders ADD CONSTRAINT orders_status_check
    CHECK (status IN ('PENDING', 'CONFIRMED', 'SHIPPING', 'COMPLETED', 'CANCELLED'));
  ALTER TABLE orders ADD CONSTRAINT orders_payment_method_check
    CHECK (payment_method IN ('COD', 'VNPAY'));
  ALTER TABLE orders ADD CONSTRAINT orders_payment_status_check
    CHECK (payment_status IN ('UNPAID', 'PAID', 'FAILED', 'REFUNDED'));

  CREATE INDEX IF NOT EXISTS orders_user_idx ON orders(user_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS orders_status_idx ON orders(status, created_at DESC);

  CREATE TABLE IF NOT EXISTS order_items (
    id           BIGSERIAL PRIMARY KEY,
    order_id     UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    product_id   TEXT NOT NULL,
    product_name TEXT NOT NULL,
    image        TEXT NOT NULL DEFAULT '',
    sku          TEXT NOT NULL DEFAULT '',
    size         TEXT NOT NULL,
    color        TEXT NOT NULL,
    unit_price   NUMERIC(14, 0) NOT NULL,
    quantity     INT NOT NULL CHECK (quantity > 0),
    line_total   NUMERIC(14, 0) NOT NULL
  );

  CREATE INDEX IF NOT EXISTS order_items_order_idx ON order_items(order_id);

  CREATE TABLE IF NOT EXISTS order_status_history (
    id          BIGSERIAL PRIMARY KEY,
    order_id    UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    from_status TEXT,
    to_status   TEXT NOT NULL,
    actor       TEXT NOT NULL DEFAULT '',
    note        TEXT NOT NULL DEFAULT '',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  CREATE INDEX IF NOT EXISTS order_history_order_idx ON order_status_history(order_id, id ASC);
`;

function generateOrderCode() {
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `ATL-${yy}${mm}${dd}-${suffix}`;
}

async function initDatabase() {
  await pool.query(SCHEMA_SQL);
}

module.exports = { pool, initDatabase, generateOrderCode };
