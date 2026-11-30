#!/usr/bin/env node
/**
 * Bộ kiểm thử tích hợp tự động toàn diện (End-to-End + Concurrency + Security + Observability)
 * Chạy bằng: node scripts/integration-test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';

const GATEWAY = process.env.GATEWAY_URL || 'http://localhost:8010';
const FRONTEND = process.env.FRONTEND_URL || 'http://localhost:3010';
const PROMETHEUS = process.env.PROMETHEUS_URL || 'http://localhost:9091';
const MAILPIT = process.env.MAILPIT_URL || 'http://localhost:8025';

async function request(path, { method = 'GET', token, body, headers = {}, baseUrl = GATEWAY } = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body ? (body instanceof FormData ? body : JSON.stringify(body)) : undefined,
    redirect: 'manual',
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, headers: res.headers, json, text };
}

async function waitUntil(fn, { timeoutMs = 8000, intervalMs = 300 } = {}) {
  const deadline = Date.now() + timeoutMs;
  let lastErr;
  while (Date.now() < deadline) {
    try {
      const val = await fn();
      if (val) return val;
    } catch (err) {
      lastErr = err;
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  if (lastErr) throw lastErr;
  throw new Error('Condition timed out');
}

let adminToken = '';
let customerToken = '';
let testProduct = null;

test('1. Hệ thống khởi chạy, Healthcheck 5 Microservices, Swagger UI & Frontend SPA', async () => {
  const health = await request('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.json.status, 'UP');
  for (const svc of ['auth', 'product', 'inventory', 'order', 'payment']) {
    assert.equal(health.json.services[svc].status, 'UP', `Service ${svc} phải UP`);
  }

  const spec = await request('/api/openapi.json');
  assert.equal(spec.status, 200);
  assert.equal(spec.json.openapi, '3.0.3');

  const docs = await request('/api/docs');
  assert.equal(docs.status, 200);
  assert.match(docs.text, /SwaggerUIBundle/);

  const ui = await request('/', { baseUrl: FRONTEND });
  assert.equal(ui.status, 200);
  assert.match(ui.text, /ATELIER/i);
});

test('2. Xác thực JWT & Phân quyền RBAC chặt chẽ tại API Gateway', async () => {
  // Chưa đăng nhập gọi giỏ hàng -> 401
  const noAuth = await request('/api/cart');
  assert.equal(noAuth.status, 401);

  // Chặn tuyệt đối đường dẫn /internal từ bên ngoài -> 403
  const internalBlocked = await request('/api/internal/orders/123');
  assert.equal(internalBlocked.status, 403);

  // Đăng nhập Customer và Admin
  const custLogin = await request('/api/auth/login', {
    method: 'POST',
    body: { email: 'customer@shop.com', password: '123456' },
  });
  assert.equal(custLogin.status, 200);
  assert.equal(custLogin.json.user.role, 'CUSTOMER');
  customerToken = custLogin.json.token;

  const admLogin = await request('/api/auth/login', {
    method: 'POST',
    body: { email: 'admin@shop.com', password: '123456' },
  });
  assert.equal(admLogin.status, 200);
  assert.equal(admLogin.json.user.role, 'ADMIN');
  adminToken = admLogin.json.token;

  // Customer cố gọi API /api/admin/* -> 403
  const forbiddenAdmin = await request('/api/admin/reports/summary', { token: customerToken });
  assert.equal(forbiddenAdmin.status, 403);
});

test('3. Admin Upload ảnh, Tạo sản phẩm mới & Đồng bộ sang Inventory qua RabbitMQ', async () => {
  // Tạo ảnh PNG 1x1 tối giản để test upload multipart
  const pngBytes = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    'base64',
  );
  const form = new FormData();
  form.append('file', new Blob([pngBytes], { type: 'image/png' }), 'test.png');

  const uploaded = await request('/api/admin/uploads', {
    method: 'POST',
    token: adminToken,
    body: form,
  });
  assert.equal(uploaded.status, 201);
  assert.ok(uploaded.json.url);

  const uniqueCode = `ATL-TST${Date.now().toString().slice(-4)}`;
  const created = await request('/api/admin/products', {
    method: 'POST',
    token: adminToken,
    body: {
      code: uniqueCode,
      name: `Áo Blazer Kiểm Thử ${uniqueCode}`,
      category: 'Áo khoác',
      price: 850000,
      material: 'Wool pha cao cấp',
      description: 'Sản phẩm phục vụ kiểm thử tích hợp tự động',
      images: [uploaded.json.url],
      variants: [
        { size: 'M', color: 'Đen' },
        { size: 'L', color: 'Be' },
      ],
    },
  });
  assert.equal(created.status, 201);
  testProduct = created.json;

  // Chờ sự kiện catalog.product.upserted khởi tạo dòng SKU trong inventory_db
  await waitUntil(async () => {
    const inv = await request(`/api/inventory/${testProduct._id}`);
    return inv.status === 200 && inv.json.length === 2;
  });

  // Nhập kho đúng 1 chiếc cho size M / Đen để kiểm thử tranh chấp tồn kho
  const receipt = await request('/api/admin/inventory/receipts', {
    method: 'POST',
    token: adminToken,
    body: {
      note: 'Nhập 1 áo duy nhất để test race condition',
      items: [
        { productId: testProduct._id, size: 'M', color: 'Đen', quantity: 1 },
        { productId: testProduct._id, size: 'L', color: 'Be', quantity: 5 },
      ],
    },
  });
  assert.equal(receipt.status, 201);
});

test('4. Chống Oversell khi tranh chấp tồn kho: 5 request đặt mua đồng thời chiếc áo cuối cùng', async () => {
  const attempts = Array.from({ length: 5 }, (_, idx) =>
    request('/api/orders', {
      method: 'POST',
      token: customerToken,
      body: {
        paymentMethod: 'COD',
        shipping: {
          recipient: `Khách Đua Đơn ${idx + 1}`,
          phone: '0909123456',
          line: '19 Nguyễn Hữu Thọ, Quận 7, TP.HCM',
        },
        items: [{ productId: testProduct._id, size: 'M', color: 'Đen', quantity: 1 }],
      },
    }),
  );

  const results = await Promise.all(attempts);
  const succeeded = results.filter((r) => r.status === 201);
  const conflicts = results.filter((r) => r.status === 409);

  assert.equal(succeeded.length, 1, 'Chỉ đúng 1 đơn hàng được phép giữ chỗ thành công');
  assert.equal(conflicts.length, 4, '4 request còn lại phải bị từ chối 409 OUT_OF_STOCK');

  const invAfter = await request(`/api/inventory/${testProduct._id}`);
  const mSku = invAfter.json.find((x) => x.size === 'M' && x.color === 'Đen');
  assert.equal(mSku.available, 0);

  // Khách hàng hủy đơn vừa đặt -> hàng giữ chỗ được giải phóng về lại available = 1
  const cancelRes = await request(`/api/orders/${succeeded[0].json.id}/cancel`, {
    method: 'POST',
    token: customerToken,
    body: { reason: 'Hoàn trả tồn kho sau test concurrency' },
  });
  assert.equal(cancelRes.status, 200);

  await waitUntil(async () => {
    const inv = await request(`/api/inventory/${testProduct._id}`);
    const row = inv.json.find((x) => x.size === 'M' && x.color === 'Đen');
    return row && row.available === 1;
  });
});

test('5. Luồng khép kín: Giỏ hàng Redis -> Đặt đơn VNPAY -> Ký HMAC-SHA512 -> RabbitMQ trừ kho thật -> Gửi Email SMTP -> Hoàn kho khi hủy', async () => {
  await request('/api/cart', { method: 'DELETE', token: customerToken });

  const cartAdd = await request('/api/cart/items', {
    method: 'POST',
    token: customerToken,
    body: { productId: testProduct._id, size: 'L', color: 'Be', quantity: 2 },
  });
  assert.equal(cartAdd.status, 200);
  assert.equal(cartAdd.json.count, 2);

  const orderRes = await request('/api/orders', {
    method: 'POST',
    token: customerToken,
    body: {
      paymentMethod: 'VNPAY',
      shipping: {
        recipient: 'Nguyễn Minh Anh',
        phone: '0909123456',
        line: '19 Nguyễn Hữu Thọ, Quận 7, TP.HCM',
      },
      note: 'Giao giờ hành chính',
    },
  });
  assert.equal(orderRes.status, 201);
  const order = orderRes.json;

  // Khởi tạo giao dịch VNPAY
  const payInit = await request('/api/payments/vnpay/create', {
    method: 'POST',
    token: customerToken,
    body: {
      orderId: order.id,
      bankCode: 'NCB',
      returnUrl: `${FRONTEND}/payment/vnpay-return`,
    },
  });
  assert.equal(payInit.status, 201);
  assert.ok(payInit.json.paymentUrl);

  // Lấy tham số từ paymentUrl và submit qua cổng VNPay Sandbox Simulator
  const urlObj = new URL(payInit.json.paymentUrl, GATEWAY);
  const formParams = new URLSearchParams();
  for (const [k, v] of urlObj.searchParams.entries()) formParams.set(k, v);
  formParams.set('selectedBank', 'NCB');
  formParams.set('outcome', '00');

  const sandboxSubmit = await fetch(`${GATEWAY}/api/payments/vnpay/sandbox/complete`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: formParams.toString(),
    redirect: 'manual',
  });
  assert.equal(sandboxSubmit.status, 303);
  const redirectLocation = sandboxSubmit.headers.get('location');
  assert.ok(redirectLocation);

  const returnUrlObj = new URL(redirectLocation);

  // Kiểm thử bảo mật: giả mạo sửa số tiền trên URL trả về phải bị từ chối chữ ký
  const tampered = new URLSearchParams(returnUrlObj.searchParams);
  tampered.set('vnp_Amount', '100');
  const tamperedRes = await request(`/api/payments/vnpay/return?${tampered.toString()}`);
  assert.equal(tamperedRes.status, 400);
  assert.equal(tamperedRes.json.code, 'INVALID_SIGNATURE');

  // Xác thực chữ ký hợp lệ
  const verifyRes = await request(`/api/payments/vnpay/return?${returnUrlObj.searchParams.toString()}`);
  assert.equal(verifyRes.status, 200);
  assert.equal(verifyRes.json.success, true);

  // Chờ sự kiện bất đồng bộ qua RabbitMQ:
  // 1) Order tự động chuyển sang CONFIRMED + PAID
  // 2) Inventory trừ kho thật (quantity từ 5 -> 3, reserved = 0)
  // 3) Notification gửi email hóa đơn thật vào Mailpit SMTP
  await waitUntil(async () => {
    const o = await request(`/api/orders/${order.id}`, { token: customerToken });
    return o.json?.status === 'CONFIRMED' && o.json?.paymentStatus === 'PAID';
  });

  await waitUntil(async () => {
    const inv = await request(`/api/inventory/${testProduct._id}`);
    const lSku = inv.json.find((x) => x.size === 'L' && x.color === 'Be');
    return lSku && lSku.quantity === 3 && lSku.reserved === 0;
  });

  await waitUntil(async () => {
    const notes = await request('/api/notifications', { token: customerToken });
    return notes.json?.some((n) => n.orderId === order.id && n.type === 'order.confirmed' && n.status === 'SENT');
  });

  // Kiểm tra hộp thư Mailpit thật sự nhận được email HTML
  const mailpitRes = await request('/api/v1/messages', { baseUrl: MAILPIT });
  assert.equal(mailpitRes.status, 200);
  assert.ok(mailpitRes.json.total > 0, 'Mailpit SMTP phải nhận được email hóa đơn');

  // Admin hủy đơn đã CONFIRMED -> hoàn kho thật từ 3 lên lại 5 + hoàn tiền VNPAY (REFUNDED)
  const adminCancel = await request(`/api/admin/orders/${order.id}/status`, {
    method: 'PATCH',
    token: adminToken,
    body: { status: 'CANCELLED', note: 'Kiểm thử hoàn kho và hoàn tiền khi Admin hủy đơn' },
  });
  assert.equal(adminCancel.status, 200);

  await waitUntil(async () => {
    const inv = await request(`/api/inventory/${testProduct._id}`);
    const lSku = inv.json.find((x) => x.size === 'L' && x.color === 'Be');
    return lSku && lSku.quantity === 5 && lSku.reserved === 0;
  });

  await waitUntil(async () => {
    const o = await request(`/api/orders/${order.id}`, { token: customerToken });
    return o.json?.paymentStatus === 'REFUNDED';
  });
});

test('6. Khóa tài khoản khách hàng có hiệu lực tức thì tại API Gateway & Prometheus thu thập đủ 6 targets', async () => {
  const tempEmail = `locktest_${Date.now()}@shop.com`;
  const reg = await request('/api/auth/register', {
    method: 'POST',
    body: { name: 'Tài Khoản Kiểm Thử Khóa', email: tempEmail, password: '123456' },
  });
  assert.equal(reg.status, 201);
  const tempToken = reg.json.token;
  const tempId = reg.json.user.id;

  const lock = await request(`/api/admin/users/${tempId}/status`, {
    method: 'PATCH',
    token: adminToken,
    body: { active: false },
  });
  assert.equal(lock.status, 200);

  const blocked = await request('/api/users/me', { token: tempToken });
  assert.equal(blocked.status, 403);
  assert.equal(blocked.json.code, 'ACCOUNT_LOCKED');

  // Xác minh Prometheus scrape đủ 6 HTTP services
  const prom = await request('/api/v1/targets', { baseUrl: PROMETHEUS });
  assert.equal(prom.status, 200);
  const fashionTargets = prom.json.data.activeTargets.filter((t) => t.labels.job === 'fashion-services');
  assert.equal(fashionTargets.length, 6);
  for (const target of fashionTargets) {
    assert.equal(target.health, 'up', `Prometheus target ${target.labels.instance} phải UP`);
  }

  // Dọn dẹp sản phẩm kiểm thử để giữ catalog Storefront luôn sạch đẹp khi demo
  if (testProduct?._id) {
    await request(`/api/admin/products/${testProduct._id}`, { method: 'DELETE', token: adminToken });
  }
});
