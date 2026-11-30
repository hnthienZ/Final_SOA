'use strict';

const { Pool } = require('pg');
const { OUTBOX_DDL } = require('../../../shared/outbox');

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

const SCHEMA_SQL = `
  ${OUTBOX_DDL}

  CREATE TABLE IF NOT EXISTS payments (
    id             UUID PRIMARY KEY,
    order_id       TEXT UNIQUE NOT NULL,
    order_code     TEXT NOT NULL DEFAULT '',
    user_id        TEXT NOT NULL DEFAULT '',
    user_email     TEXT NOT NULL DEFAULT '',
    amount         NUMERIC(14, 0) NOT NULL,
    method         TEXT NOT NULL CHECK (method IN ('COD', 'VNPAY')),
    status         TEXT NOT NULL CHECK (status IN ('PENDING', 'UNPAID', 'PAID', 'FAILED', 'REFUNDED')),
    txn_ref        TEXT UNIQUE,
    bank_code      TEXT NOT NULL DEFAULT '',
    transaction_no TEXT NOT NULL DEFAULT '',
    response_code  TEXT NOT NULL DEFAULT '',
    paid_at        TIMESTAMPTZ,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_method_check;
  ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_status_check;

  ALTER TABLE payments ADD COLUMN IF NOT EXISTS order_code TEXT NOT NULL DEFAULT '';
  ALTER TABLE payments ADD COLUMN IF NOT EXISTS user_id TEXT NOT NULL DEFAULT '';
  ALTER TABLE payments ADD COLUMN IF NOT EXISTS user_email TEXT NOT NULL DEFAULT '';
  ALTER TABLE payments ADD COLUMN IF NOT EXISTS txn_ref TEXT;
  ALTER TABLE payments ADD COLUMN IF NOT EXISTS bank_code TEXT NOT NULL DEFAULT '';
  ALTER TABLE payments ADD COLUMN IF NOT EXISTS transaction_no TEXT NOT NULL DEFAULT '';
  ALTER TABLE payments ADD COLUMN IF NOT EXISTS response_code TEXT NOT NULL DEFAULT '';
  ALTER TABLE payments ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ;
  ALTER TABLE payments ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

  UPDATE payments SET method = 'VNPAY' WHERE method = 'ONLINE';
  ALTER TABLE payments ADD CONSTRAINT payments_method_check CHECK (method IN ('COD', 'VNPAY'));
  ALTER TABLE payments ADD CONSTRAINT payments_status_check CHECK (status IN ('PENDING', 'UNPAID', 'PAID', 'FAILED', 'REFUNDED'));

  CREATE UNIQUE INDEX IF NOT EXISTS payments_txn_ref_idx ON payments(txn_ref) WHERE txn_ref IS NOT NULL;

  CREATE TABLE IF NOT EXISTS notifications (
    id         BIGSERIAL PRIMARY KEY,
    event_id   TEXT UNIQUE NOT NULL,
    type       TEXT NOT NULL DEFAULT '',
    subject    TEXT NOT NULL DEFAULT '',
    user_email TEXT NOT NULL DEFAULT '',
    order_id   TEXT,
    order_code TEXT NOT NULL DEFAULT '',
    channel    TEXT NOT NULL DEFAULT 'EMAIL',
    status     TEXT NOT NULL DEFAULT 'SENT',
    error      TEXT,
    payload    JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  ALTER TABLE notifications ADD COLUMN IF NOT EXISTS type TEXT NOT NULL DEFAULT '';
  ALTER TABLE notifications ADD COLUMN IF NOT EXISTS subject TEXT NOT NULL DEFAULT '';
  ALTER TABLE notifications ADD COLUMN IF NOT EXISTS order_code TEXT NOT NULL DEFAULT '';
  ALTER TABLE notifications ADD COLUMN IF NOT EXISTS channel TEXT NOT NULL DEFAULT 'EMAIL';
  ALTER TABLE notifications ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'SENT';
  ALTER TABLE notifications ADD COLUMN IF NOT EXISTS error TEXT;
  ALTER TABLE notifications ALTER COLUMN payload SET DEFAULT '{}'::jsonb;
  DO $$
  BEGIN
    IF EXISTS (
      SELECT 1 FROM information_schema.columns WHERE table_name = 'notifications' AND column_name = 'event'
    ) THEN
      EXECUTE 'UPDATE notifications SET type = event WHERE type = ''''';
      EXECUTE 'ALTER TABLE notifications ALTER COLUMN event SET DEFAULT ''''';
    END IF;
  END $$;
`;

async function initDatabase() {
  await pool.query(SCHEMA_SQL);
}

module.exports = { pool, initDatabase };
