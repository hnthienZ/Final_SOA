'use strict';

const { randomUUID } = require('crypto');
const {
  createService,
  asyncHandler,
  requireUser,
  requireAdmin,
  retry,
  callService,
  internalHeaders,
} = require('../../../shared/http');
const { createBus } = require('../../../shared/bus');
const { enqueueEvent, startOutboxDispatcher, processOnce, withTransaction } = require('../../../shared/outbox');
const { badRequest, forbidden, notFound, conflict } = require('../../../shared/errors');
const { pool, initDatabase } = require('./db');
const {
  hasExternalVnpay,
  getVietQrConfig,
  createPaymentUrl,
  verifyReturnQuery,
  signParams,
  buildSignData,
  getSigningCredentials,
  formatVnpDate,
  renderSandboxHtml,
  VNPAY_MESSAGES,
} = require('./vnpay');
const { getSmtpConfig, createTransporter, resolveRecipient, buildEmailTemplate } = require('./mailer');

const { app, log, metrics, addHealthCheck, start } = createService('payment-service');
const bus = createBus({ url: process.env.RABBIT_URL, log, metrics });
const transporter = createTransporter();

const paymentsCounter = metrics.counter('fashion_payments_total', 'Số giao dịch thanh toán theo phương thức và kết quả');
const emailsCounter = metrics.counter('fashion_notifications_sent_total', 'Số email thông báo đã xử lý');

addHealthCheck('postgres', () => pool.query('SELECT 1'));
addHealthCheck('rabbitmq', async () => {
  if (!bus.isConnected()) throw new Error('RabbitMQ disconnected');
});

function mapPayment(row) {
  return {
    id: row.id,
    orderId: row.order_id,
    orderCode: row.order_code,
    userId: row.user_id,
    userEmail: row.user_email,
    amount: Number(row.amount),
    method: row.method,
    status: row.status,
    txnRef: row.txn_ref || '',
    bankCode: row.bank_code || '',
    transactionNo: row.transaction_no || '',
    responseCode: row.response_code || '',
    paidAt: row.paid_at,
    createdAt: row.created_at,
  };
}

function mapNotification(row) {
  return {
    id: Number(row.id),
    type: row.type,
    event: row.type,
    subject: row.subject,
    userEmail: row.user_email,
    orderId: row.order_id,
    orderCode: row.order_code,
    channel: row.channel,
    status: row.status,
    error: row.error,
    payload: row.payload,
    createdAt: row.created_at,
  };
}

// --- VNPay Payment Endpoints ---

app.post(
  '/payments/vnpay/create',
  requireUser,
  asyncHandler(async (req, res) => {
    const orderId = String(req.body.orderId || '').trim();
    const bankCode = String(req.body.bankCode || '').trim().toUpperCase();
    const returnUrl = String(req.body.returnUrl || '').trim();
    if (!orderId || !returnUrl) throw badRequest('orderId và returnUrl là bắt buộc');

    const order = await callService(`${process.env.ORDER_URL}/internal/orders/${encodeURIComponent(orderId)}`, {
      headers: internalHeaders(),
      serviceName: 'Order Service',
    });

    if (String(order.userId) !== req.user.id) throw forbidden('Bạn không sở hữu đơn hàng này');
    if (order.paymentMethod !== 'VNPAY') throw conflict('Đơn hàng này không sử dụng phương thức VNPay');
    if (order.status === 'CANCELLED') throw conflict('Đơn hàng đã hủy, không thể thanh toán');
    if (order.paymentStatus === 'PAID') throw conflict('Đơn hàng này đã được thanh toán');

    const txnRef = `${order.code}-${Date.now().toString().slice(-6)}`;
    const { rows } = await pool.query(
      `INSERT INTO payments (id, order_id, order_code, user_id, user_email, amount, method, status, txn_ref, bank_code)
       VALUES ($1, $2, $3, $4, $5, $6, 'VNPAY', 'PENDING', $7, $8)
       ON CONFLICT (order_id) DO UPDATE
         SET txn_ref = EXCLUDED.txn_ref,
             amount = EXCLUDED.amount,
             bank_code = EXCLUDED.bank_code,
             status = CASE WHEN payments.status = 'PAID' THEN 'PAID' ELSE 'PENDING' END,
             updated_at = now()
       RETURNING *`,
      [randomUUID(), order.id, order.code, req.user.id, req.user.email, order.total, txnRef, bankCode],
    );

    if (rows[0].status === 'PAID') throw conflict('Đơn hàng đã thanh toán');

    const ipAddr = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '127.0.0.1')
      .split(',')[0]
      .trim();
    const { paymentUrl, mode } = createPaymentUrl({
      txnRef: rows[0].txn_ref,
      amount: rows[0].amount,
      orderCode: order.code,
      bankCode,
      returnUrl,
      ipAddr,
    });

    paymentsCounter.inc({ method: 'VNPAY', status: 'initiated' });
    res.status(201).json({ paymentUrl, txnRef: rows[0].txn_ref, mode });
  }),
);

// Cổng giả lập VNPay Sandbox & VietQR (dùng cùng thuật toán ký HMAC-SHA512)
app.get('/payments/vnpay/sandbox', (req, res) => {
  const creds = getSigningCredentials();
  const expected = signParams(req.query, creds.hashSecret).toLowerCase();
  if (!req.query.vnp_SecureHash || String(req.query.vnp_SecureHash).toLowerCase() !== expected) {
    return res.status(400).type('html').send('<h1>Chữ ký giao dịch VNPAY không hợp lệ (Invalid Signature)</h1>');
  }
  return res.type('html').send(renderSandboxHtml(req.query));
});

app.post('/payments/vnpay/sandbox/complete', (req, res) => {
  const creds = getSigningCredentials();
  const original = {};
  for (const [k, v] of Object.entries(req.body || {})) {
    if (k.startsWith('vnp_')) original[k] = v;
  }
  const expected = signParams(original, creds.hashSecret).toLowerCase();
  if (!original.vnp_SecureHash || String(original.vnp_SecureHash).toLowerCase() !== expected) {
    return res.status(400).send('Invalid signature');
  }

  const responseCode = req.body.outcome === '00' ? '00' : '24';
  const callbackParams = {
    vnp_Amount: original.vnp_Amount,
    vnp_BankCode: String(req.body.selectedBank || original.vnp_BankCode || 'NCB'),
    vnp_BankTranNo: `VNP${Date.now().toString().slice(-8)}`,
    vnp_CardType: 'ATM',
    vnp_OrderInfo: original.vnp_OrderInfo,
    vnp_PayDate: formatVnpDate(),
    vnp_ResponseCode: responseCode,
    vnp_TmnCode: creds.tmnCode,
    vnp_TransactionNo: responseCode === '00' ? String(Math.floor(14000000 + Math.random() * 900000)) : '0',
    vnp_TransactionStatus: responseCode,
    vnp_TxnRef: original.vnp_TxnRef,
  };
  const hash = signParams(callbackParams, creds.hashSecret);
  const redirectTarget = `${original.vnp_ReturnUrl}?${buildSignData(callbackParams)}&vnp_SecureHash=${hash}`;
  return res.redirect(303, redirectTarget);
});

async function settleVnpayCallback(query) {
  const verification = verifyReturnQuery(query);
  if (!verification.valid) {
    throw badRequest('Chữ ký vnp_SecureHash không hợp lệ', 'INVALID_SIGNATURE');
  }

  const txnRef = String(query.vnp_TxnRef || '');
  const responseCode = verification.responseCode;
  const bankCode = String(query.vnp_BankCode || '');
  const transactionNo = String(query.vnp_TransactionNo || '');
  const payDate = String(query.vnp_PayDate || '');
  const amountFromGateway = Math.round(Number(query.vnp_Amount || 0) / 100);
  const success = responseCode === '00' && String(query.vnp_TransactionStatus || '00') === '00';

  const result = await withTransaction(pool, async (client) => {
    const { rows } = await client.query('SELECT * FROM payments WHERE txn_ref = $1 FOR UPDATE', [txnRef]);
    const payment = rows[0];
    if (!payment) throw notFound('Không tìm thấy giao dịch tương ứng với mã tham chiếu');
    if (Number(payment.amount) !== amountFromGateway) {
      throw badRequest('Số tiền đối soát không khớp với đơn hàng', 'AMOUNT_MISMATCH');
    }

    if (payment.status === 'PENDING' || (payment.status === 'FAILED' && success)) {
      const nextStatus = success ? 'PAID' : 'FAILED';
      const updated = await client.query(
        `UPDATE payments
         SET status = $1,
             bank_code = $2,
             transaction_no = $3,
             response_code = $4,
             paid_at = CASE WHEN $1 = 'PAID' THEN now() ELSE paid_at END,
             updated_at = now()
         WHERE id = $5
         RETURNING *`,
        [nextStatus, bankCode, transactionNo, responseCode, payment.id],
      );

      await enqueueEvent(client, success ? 'payment.success' : 'payment.failed', {
        paymentId: payment.id,
        orderId: payment.order_id,
        orderCode: payment.order_code,
        userId: payment.user_id,
        userEmail: payment.user_email,
        amount: Number(payment.amount),
        method: 'VNPAY',
        txnRef,
        bankCode,
        transactionNo,
        responseCode,
      });
      paymentsCounter.inc({ method: 'VNPAY', status: nextStatus });
      return updated.rows[0];
    }

    return payment;
  });

  return {
    success: result.status === 'PAID',
    orderId: result.order_id,
    orderCode: result.order_code,
    txnRef: result.txn_ref,
    amount: Number(result.amount),
    responseCode,
    message: VNPAY_MESSAGES[responseCode] || verification.message,
    bankCode: result.bank_code || bankCode,
    transactionNo: result.transaction_no || transactionNo,
    payDate,
  };
}

app.get(
  '/payments/vnpay/return',
  asyncHandler(async (req, res) => {
    const outcome = await settleVnpayCallback(req.query);
    res.json(outcome);
  }),
);

app.get('/payments/vnpay/ipn', async (req, res) => {
  try {
    await settleVnpayCallback(req.query);
    res.json({ RspCode: '00', Message: 'Confirm Success' });
  } catch (error) {
    const codeMap = { INVALID_SIGNATURE: '97', NOT_FOUND: '01', AMOUNT_MISMATCH: '04' };
    res.json({ RspCode: codeMap[error.code] || '99', Message: error.message });
  }
});

// --- Customer Payment & Notification Queries ---

app.get(
  '/payments/my',
  requireUser,
  asyncHandler(async (req, res) => {
    const { rows } = await pool.query('SELECT * FROM payments WHERE user_id = $1 ORDER BY created_at DESC', [
      req.user.id,
    ]);
    res.json(rows.map(mapPayment));
  }),
);

app.get(
  '/notifications',
  requireUser,
  asyncHandler(async (req, res) => {
    const { rows } = await pool.query(
      'SELECT * FROM notifications WHERE user_email = $1 ORDER BY created_at DESC LIMIT 100',
      [req.user.email],
    );
    res.json(rows.map(mapNotification));
  }),
);

// --- Admin Reconciliation & Email Audit Logs ---

app.get(
  '/admin/payments',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const status = String(req.query.status || '').trim().toUpperCase();
    const method = String(req.query.method || '').trim().toUpperCase();
    const params = [];
    const clauses = [];
    if (status && status !== 'ALL') {
      params.push(status);
      clauses.push(`status = $${params.length}`);
    }
    if (method && method !== 'ALL') {
      params.push(method);
      clauses.push(`method = $${params.length}`);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const { rows } = await pool.query(`SELECT * FROM payments ${where} ORDER BY created_at DESC LIMIT 300`, params);
    res.json(rows.map(mapPayment));
  }),
);

app.get(
  '/admin/payments/summary',
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const [byStatus, byMethod, totals] = await Promise.all([
      pool.query(
        'SELECT status, COUNT(*)::int AS count, COALESCE(SUM(amount), 0)::numeric AS amount FROM payments GROUP BY status',
      ),
      pool.query(
        'SELECT method, COUNT(*)::int AS count, COALESCE(SUM(amount), 0)::numeric AS amount FROM payments GROUP BY method',
      ),
      pool.query(
        `SELECT
           COALESCE(SUM(amount) FILTER (WHERE status = 'PAID'), 0)::numeric AS paid_amount,
           COALESCE(SUM(amount) FILTER (WHERE status = 'REFUNDED'), 0)::numeric AS refunded_amount
         FROM payments`,
      ),
    ]);

    res.json({
      byStatus: byStatus.rows.map((r) => ({ status: r.status, count: r.count, amount: Number(r.amount) })),
      byMethod: byMethod.rows.map((r) => ({ method: r.method, count: r.count, amount: Number(r.amount) })),
      paidAmount: Number(totals.rows[0]?.paid_amount || 0),
      refundedAmount: Number(totals.rows[0]?.refunded_amount || 0),
    });
  }),
);

app.get(
  '/admin/notifications/config',
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const smtp = getSmtpConfig();
    const vietqr = getVietQrConfig();
    res.json({
      smtp: {
        host: smtp.host || 'disabled',
        port: smtp.port,
        user: smtp.user || null,
        mode: smtp.isLocalMailpit ? 'mailpit_local' : 'external_smtp',
        from: smtp.from,
      },
      vnpay: {
        mode: hasExternalVnpay() ? 'vnpay_sandbox_external' : 'vnpay_sandbox_simulator',
        tmnCode: hasExternalVnpay() ? process.env.VNPAY_TMN_CODE.trim() : 'ATELIER1 (Simulator)',
      },
      vietqr: {
        configured: vietqr.configured,
        accountName: vietqr.configured ? vietqr.accountName : 'ATELIER DEMO SANDBOX',
      },
    });
  }),
);

app.post(
  '/admin/notifications/test',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const to = String(req.body.to || '').trim();
    if (!to || !to.includes('@')) throw badRequest('Vui lòng nhập địa chỉ email nhận kiểm tra hợp lệ');
    const smtp = getSmtpConfig();
    const tpl = buildEmailTemplate({ event: 'smtp.test', orderCode: 'TEST-SMTP' });
    let status = 'SENT';
    let sendError = null;

    if (!transporter) throw badRequest('Chưa cấu hình SMTP_HOST');
    try {
      await transporter.sendMail({
        from: smtp.from,
        to,
        subject: tpl.subject,
        html: tpl.html,
      });
    } catch (error) {
      status = 'FAILED';
      sendError = error.message;
    }

    const { rows } = await pool.query(
      `INSERT INTO notifications (event_id, type, subject, user_email, order_id, order_code, channel, status, error, payload)
       VALUES ($1, 'smtp.test', $2, $3, NULL, 'TEST-SMTP', 'EMAIL', $4, $5, $6)
       RETURNING *`,
      [randomUUID(), tpl.subject, to, status, sendError, JSON.stringify({ to, host: smtp.host })],
    );
    emailsCounter.inc({ event: 'smtp.test', status });

    if (status === 'FAILED') {
      throw badRequest(`Gửi email thất bại (${smtp.host}:${smtp.port}): ${sendError}`, 'SMTP_SEND_FAILED');
    }
    res.status(201).json(mapNotification(rows[0]));
  }),
);

app.get(
  '/admin/notifications',
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const { rows } = await pool.query('SELECT * FROM notifications ORDER BY created_at DESC LIMIT 200');
    res.json(rows.map(mapNotification));
  }),
);

// --- RabbitMQ Consumers ---

async function handleOrderAccountingEvent(event) {
  await processOnce(pool, 'payment.order_events', event.eventId, async (client) => {
    if (event.event === 'order.created') {
      const initialStatus = event.paymentMethod === 'COD' ? 'UNPAID' : 'PENDING';
      await client.query(
        `INSERT INTO payments (id, order_id, order_code, user_id, user_email, amount, method, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (order_id) DO NOTHING`,
        [
          randomUUID(),
          event.orderId,
          event.orderCode || '',
          String(event.userId || ''),
          event.userEmail || '',
          event.total,
          event.paymentMethod === 'VNPAY' ? 'VNPAY' : 'COD',
          initialStatus,
        ],
      );
    } else if (event.event === 'order.completed') {
      await client.query(
        `UPDATE payments
         SET status = 'PAID', paid_at = COALESCE(paid_at, now()), updated_at = now()
         WHERE order_id = $1 AND method = 'COD'`,
        [event.orderId],
      );
      paymentsCounter.inc({ method: 'COD', status: 'PAID' });
    } else if (event.event === 'order.cancelled') {
      const { rows } = await client.query('SELECT * FROM payments WHERE order_id = $1 FOR UPDATE', [event.orderId]);
      const p = rows[0];
      if (!p) return;
      if (p.status === 'PAID') {
        await client.query(`UPDATE payments SET status = 'REFUNDED', updated_at = now() WHERE id = $1`, [p.id]);
        await enqueueEvent(client, 'payment.refunded', {
          paymentId: p.id,
          orderId: p.order_id,
          orderCode: p.order_code,
          userEmail: p.user_email,
          amount: Number(p.amount),
          method: p.method,
        });
        paymentsCounter.inc({ method: p.method, status: 'REFUNDED' });
      } else if (p.status === 'PENDING' || p.status === 'UNPAID') {
        await client.query(`UPDATE payments SET status = 'FAILED', updated_at = now() WHERE id = $1`, [p.id]);
      }
    }
  });
}

async function handleNotificationEvent(event) {
  if (!event.userEmail) return;
  const tpl = buildEmailTemplate(event);
  if (!tpl) return;

  const already = await pool.query('SELECT 1 FROM notifications WHERE event_id = $1', [String(event.eventId)]);
  if (already.rowCount) return;

  const smtp = getSmtpConfig();
  const actualRecipient = resolveRecipient(event.userEmail);
  let status = 'SENT';
  let sendError = null;
  if (transporter) {
    try {
      await transporter.sendMail({
        from: smtp.from,
        to: actualRecipient,
        subject: tpl.subject,
        html: tpl.html,
      });
    } catch (error) {
      status = 'FAILED';
      sendError = error.message;
      log.warn('smtp delivery failed', { to: actualRecipient, event: event.event, error: error.message });
    }
  } else {
    log.info('simulated email notification', { to: actualRecipient, subject: tpl.subject });
  }

  await pool.query(
    `INSERT INTO notifications (event_id, type, subject, user_email, order_id, order_code, channel, status, error, payload)
     VALUES ($1, $2, $3, $4, $5, $6, 'EMAIL', $7, $8, $9)
     ON CONFLICT (event_id) DO NOTHING`,
    [
      String(event.eventId),
      event.event,
      tpl.subject,
      event.userEmail,
      event.orderId || null,
      event.orderCode || '',
      status,
      sendError,
      JSON.stringify({ ...event, deliveredTo: actualRecipient }),
    ],
  );
  emailsCounter.inc({ event: event.event, status });
}

start(Number(process.env.PORT || 8006), async () => {
  await retry('payment_db', initDatabase, { log });
  await bus.subscribe(
    'payment.order_events',
    ['order.created', 'order.completed', 'order.cancelled'],
    handleOrderAccountingEvent,
  );
  await bus.subscribe(
    'notification.events',
    [
      'order.created',
      'order.confirmed',
      'order.shipping',
      'order.completed',
      'order.cancelled',
      'payment.success',
      'payment.refunded',
    ],
    handleNotificationEvent,
  );
  await bus.connect();
  startOutboxDispatcher({ pool, bus, log });
});
