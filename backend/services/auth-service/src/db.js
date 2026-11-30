'use strict';

const { Pool } = require('pg');
const bcrypt = require('bcryptjs');

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

const SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS users (
    id            SERIAL PRIMARY KEY,
    email         TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role          TEXT NOT NULL CHECK (role IN ('CUSTOMER', 'ADMIN')),
    name          TEXT NOT NULL DEFAULT '',
    phone         TEXT NOT NULL DEFAULT '',
    address       TEXT NOT NULL DEFAULT '',
    active        BOOLEAN NOT NULL DEFAULT true,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  ALTER TABLE users ADD COLUMN IF NOT EXISTS name TEXT NOT NULL DEFAULT '';
  ALTER TABLE users ADD COLUMN IF NOT EXISTS phone TEXT NOT NULL DEFAULT '';
  ALTER TABLE users ADD COLUMN IF NOT EXISTS address TEXT NOT NULL DEFAULT '';
  ALTER TABLE users ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT true;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

  CREATE TABLE IF NOT EXISTS user_addresses (
    id         SERIAL PRIMARY KEY,
    user_id    INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    recipient  TEXT NOT NULL,
    phone      TEXT NOT NULL,
    line       TEXT NOT NULL,
    is_default BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  CREATE INDEX IF NOT EXISTS user_addresses_user_idx ON user_addresses(user_id);
`;

async function initDatabase() {
  await pool.query(SCHEMA_SQL);

  const demoUsers = [
    {
      email: 'customer@shop.com',
      password: process.env.DEMO_CUSTOMER_PASSWORD || '123456',
      role: 'CUSTOMER',
      name: 'Nguyễn Minh Anh',
      phone: '0909123456',
      defaultAddress: '19 Nguyễn Hữu Thọ, Phường Tân Phong, Quận 7, TP. Hồ Chí Minh',
    },
    {
      email: 'admin@shop.com',
      password: process.env.DEMO_ADMIN_PASSWORD || '123456',
      role: 'ADMIN',
      name: 'Quản trị viên Atelier',
      phone: '0909888999',
      defaultAddress: null,
    },
  ];

  for (const demo of demoUsers) {
    const hash = await bcrypt.hash(demo.password, 10);
    const { rows } = await pool.query(
      `INSERT INTO users (email, password_hash, role, name, phone)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (email) DO UPDATE SET
         name = CASE WHEN users.name = '' THEN EXCLUDED.name ELSE users.name END,
         phone = CASE WHEN users.phone = '' THEN EXCLUDED.phone ELSE users.phone END
       RETURNING id`,
      [demo.email, hash, demo.role, demo.name, demo.phone],
    );

    if (demo.defaultAddress && rows[0]) {
      const existing = await pool.query('SELECT 1 FROM user_addresses WHERE user_id = $1 LIMIT 1', [rows[0].id]);
      if (!existing.rowCount) {
        await pool.query(
          'INSERT INTO user_addresses (user_id, recipient, phone, line, is_default) VALUES ($1, $2, $3, $4, true)',
          [rows[0].id, demo.name, demo.phone, demo.defaultAddress],
        );
      }
    }
  }
}

module.exports = { pool, initDatabase };
