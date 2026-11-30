'use strict';

const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { createService, asyncHandler, requireUser, requireAdmin, retry } = require('../../../shared/http');
const { badRequest, unauthorized, forbidden, notFound, conflict } = require('../../../shared/errors');
const { withTransaction } = require('../../../shared/outbox');
const { pool, initDatabase } = require('./db');

const { app, log, metrics, addHealthCheck, start } = createService('auth-service');
const authCounter = metrics.counter('fashion_auth_events_total', 'Số sự kiện xác thực (login, register, failed)');

addHealthCheck('postgres', () => pool.query('SELECT 1'));

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function mapUser(row) {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    phone: row.phone,
    role: row.role,
    scope: row.role === 'ADMIN' ? 'ROLE_ADMIN' : 'ROLE_USER',
    createdAt: row.created_at,
  };
}

function mapAddress(row) {
  return {
    id: row.id,
    recipient: row.recipient,
    phone: row.phone,
    line: row.line,
    isDefault: row.is_default,
    createdAt: row.created_at,
  };
}

function signToken(user) {
  const scope = user.role === 'ADMIN' ? 'ROLE_ADMIN' : 'ROLE_USER';
  return jwt.sign(
    { id: user.id, email: user.email, name: user.name, role: user.role, scope },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '12h' },
  );
}

// --- Public Auth Endpoints ---

app.post(
  '/auth/register',
  asyncHandler(async (req, res) => {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    const name = String(req.body.name || '').trim() || email.split('@')[0];
    const phone = String(req.body.phone || '').trim();

    if (!EMAIL_RE.test(email)) throw badRequest('Địa chỉ email không hợp lệ', 'INVALID_EMAIL');
    if (password.length < 6) throw badRequest('Mật khẩu phải có ít nhất 6 ký tự', 'WEAK_PASSWORD');

    const passwordHash = await bcrypt.hash(password, 10);
    let created;
    try {
      const { rows } = await pool.query(
        `INSERT INTO users (email, password_hash, role, name, phone)
         VALUES ($1, $2, 'CUSTOMER', $3, $4)
         RETURNING id, email, name, phone, role, active, created_at`,
        [email, passwordHash, name, phone],
      );
      created = rows[0];
    } catch (error) {
      if (error.code === '23505') throw conflict('Email này đã được đăng ký', 'EMAIL_EXISTS');
      throw error;
    }

    authCounter.inc({ action: 'register', result: 'success' });
    const user = mapUser(created);
    res.status(201).json({ token: signToken(user), user });
  }),
);

app.post(
  '/auth/login',
  asyncHandler(async (req, res) => {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    if (!email || !password) throw badRequest('Vui lòng nhập email và mật khẩu');

    const { rows } = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
    const account = rows[0];
    if (!account || !(await bcrypt.compare(password, account.password_hash))) {
      authCounter.inc({ action: 'login', result: 'invalid_credentials' });
      throw unauthorized('Email hoặc mật khẩu không chính xác', 'INVALID_CREDENTIALS');
    }
    if (!account.active) {
      authCounter.inc({ action: 'login', result: 'locked' });
      throw forbidden('Tài khoản của bạn đã bị khóa, vui lòng liên hệ quản trị viên', 'ACCOUNT_LOCKED');
    }

    authCounter.inc({ action: 'login', result: 'success' });
    const user = mapUser(account);
    res.json({ token: signToken(user), user });
  }),
);

// Gateway gọi để kiểm tra token còn hiệu lực & tài khoản chưa bị khóa
app.get(
  '/auth/verify',
  asyncHandler(async (req, res) => {
    const raw = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (!raw) throw unauthorized();
    let decoded;
    try {
      decoded = jwt.verify(raw, process.env.JWT_SECRET);
    } catch {
      throw unauthorized('Phiên đăng nhập không hợp lệ hoặc đã hết hạn', 'INVALID_TOKEN');
    }
    const { rows } = await pool.query('SELECT id, email, name, phone, role, active, created_at FROM users WHERE id = $1', [
      decoded.id,
    ]);
    const account = rows[0];
    if (!account) throw unauthorized('Tài khoản không tồn tại', 'USER_NOT_FOUND');
    if (!account.active) throw forbidden('Tài khoản đã bị khóa', 'ACCOUNT_LOCKED');
    res.json(mapUser(account));
  }),
);

// --- Profile & Address Book (Customer / Authenticated User) ---

app.get(
  '/users/me',
  requireUser,
  asyncHandler(async (req, res) => {
    const { rows } = await pool.query(
      'SELECT id, email, name, phone, role, active, created_at FROM users WHERE id = $1',
      [req.user.id],
    );
    if (!rows[0]) throw notFound('Không tìm thấy người dùng');
    if (!rows[0].active) throw forbidden('Tài khoản đã bị khóa', 'ACCOUNT_LOCKED');
    res.json(mapUser(rows[0]));
  }),
);

app.put(
  '/users/me',
  requireUser,
  asyncHandler(async (req, res) => {
    const name = String(req.body.name || '').trim();
    const phone = String(req.body.phone || '').trim();
    if (!name) throw badRequest('Họ và tên không được để trống');
    if (phone && !/^[0-9+\-\s]{8,15}$/.test(phone)) throw badRequest('Số điện thoại không hợp lệ');

    const { rows } = await pool.query(
      `UPDATE users SET name = $1, phone = $2, updated_at = now()
       WHERE id = $3 AND active = true
       RETURNING id, email, name, phone, role, created_at`,
      [name, phone, req.user.id],
    );
    if (!rows[0]) throw forbidden('Tài khoản không hoạt động');
    res.json(mapUser(rows[0]));
  }),
);

app.put(
  '/users/me/password',
  requireUser,
  asyncHandler(async (req, res) => {
    const currentPassword = String(req.body.currentPassword || '');
    const newPassword = String(req.body.newPassword || '');
    if (newPassword.length < 6) throw badRequest('Mật khẩu mới phải có ít nhất 6 ký tự');

    const { rows } = await pool.query('SELECT password_hash FROM users WHERE id = $1 AND active = true', [req.user.id]);
    if (!rows[0]) throw notFound('Không tìm thấy tài khoản');
    const valid = await bcrypt.compare(currentPassword, rows[0].password_hash);
    if (!valid) throw badRequest('Mật khẩu hiện tại không đúng', 'WRONG_PASSWORD');

    const hash = await bcrypt.hash(newPassword, 10);
    await pool.query('UPDATE users SET password_hash = $1, updated_at = now() WHERE id = $2', [hash, req.user.id]);
    res.json({ updated: true });
  }),
);

app.get(
  '/users/me/addresses',
  requireUser,
  asyncHandler(async (req, res) => {
    const { rows } = await pool.query(
      'SELECT * FROM user_addresses WHERE user_id = $1 ORDER BY is_default DESC, id DESC',
      [req.user.id],
    );
    res.json(rows.map(mapAddress));
  }),
);

app.post(
  '/users/me/addresses',
  requireUser,
  asyncHandler(async (req, res) => {
    const recipient = String(req.body.recipient || '').trim();
    const phone = String(req.body.phone || '').trim();
    const line = String(req.body.line || '').trim();
    const wantDefault = Boolean(req.body.isDefault);

    if (!recipient || !phone || !line) throw badRequest('Vui lòng nhập đủ người nhận, số điện thoại và địa chỉ');

    const address = await withTransaction(pool, async (client) => {
      const countRes = await client.query('SELECT COUNT(*)::int AS cnt FROM user_addresses WHERE user_id = $1', [
        req.user.id,
      ]);
      const isDefault = wantDefault || countRes.rows[0].cnt === 0;
      if (isDefault) {
        await client.query('UPDATE user_addresses SET is_default = false WHERE user_id = $1', [req.user.id]);
      }
      const { rows } = await client.query(
        `INSERT INTO user_addresses (user_id, recipient, phone, line, is_default)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING *`,
        [req.user.id, recipient, phone, line, isDefault],
      );
      return rows[0];
    });

    res.status(201).json(mapAddress(address));
  }),
);

app.put(
  '/users/me/addresses/:id',
  requireUser,
  asyncHandler(async (req, res) => {
    const recipient = String(req.body.recipient || '').trim();
    const phone = String(req.body.phone || '').trim();
    const line = String(req.body.line || '').trim();
    const wantDefault = req.body.isDefault;

    if (!recipient || !phone || !line) throw badRequest('Vui lòng nhập đủ người nhận, số điện thoại và địa chỉ');

    const updated = await withTransaction(pool, async (client) => {
      if (wantDefault === true) {
        await client.query('UPDATE user_addresses SET is_default = false WHERE user_id = $1', [req.user.id]);
      }
      const { rows } = await client.query(
        `UPDATE user_addresses
         SET recipient = $1, phone = $2, line = $3, is_default = COALESCE($4, is_default)
         WHERE id = $5 AND user_id = $6
         RETURNING *`,
        [recipient, phone, line, typeof wantDefault === 'boolean' ? wantDefault : null, req.params.id, req.user.id],
      );
      if (!rows[0]) throw notFound('Không tìm thấy địa chỉ');
      return rows[0];
    });

    res.json(mapAddress(updated));
  }),
);

app.delete(
  '/users/me/addresses/:id',
  requireUser,
  asyncHandler(async (req, res) => {
    await withTransaction(pool, async (client) => {
      const { rows } = await client.query(
        'DELETE FROM user_addresses WHERE id = $1 AND user_id = $2 RETURNING is_default',
        [req.params.id, req.user.id],
      );
      if (!rows[0]) throw notFound('Không tìm thấy địa chỉ');
      if (rows[0].is_default) {
        await client.query(
          `UPDATE user_addresses SET is_default = true
           WHERE id = (SELECT id FROM user_addresses WHERE user_id = $1 ORDER BY id DESC LIMIT 1)`,
          [req.user.id],
        );
      }
    });
    res.json({ deleted: true });
  }),
);

// --- Admin Customer Management ---

app.get(
  '/admin/users',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const search = String(req.query.search || '').trim();
    const params = [];
    let where = "WHERE u.role = 'CUSTOMER'";
    if (search) {
      params.push(`%${search}%`);
      where += ` AND (u.email ILIKE $1 OR u.name ILIKE $1 OR u.phone ILIKE $1)`;
    }
    const { rows } = await pool.query(
      `SELECT u.id, u.email, u.name, u.phone, u.role, u.active, u.created_at,
              COUNT(a.id)::int AS address_count
       FROM users u
       LEFT JOIN user_addresses a ON a.user_id = u.id
       ${where}
       GROUP BY u.id
       ORDER BY u.created_at DESC`,
      params,
    );
    res.json(
      rows.map((r) => ({
        ...mapUser(r),
        active: r.active,
        addressCount: r.address_count,
      })),
    );
  }),
);

app.patch(
  '/admin/users/:id/status',
  requireAdmin,
  asyncHandler(async (req, res) => {
    if (typeof req.body.active !== 'boolean') throw badRequest('Trường active phải là kiểu boolean');
    const { rows } = await pool.query(
      `UPDATE users SET active = $1, updated_at = now()
       WHERE id = $2 AND role = 'CUSTOMER'
       RETURNING id, email, active`,
      [req.body.active, req.params.id],
    );
    if (!rows[0]) throw notFound('Không tìm thấy tài khoản khách hàng');
    res.json(rows[0]);
  }),
);

start(Number(process.env.PORT || 8001), () => retry('auth_db', initDatabase, { log }));
