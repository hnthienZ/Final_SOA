'use strict';

const nodemailer = require('nodemailer');

const money = (n) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(Number(n) || 0);

function getSmtpConfig() {
  const host = String(process.env.SMTP_HOST || '').trim();
  const port = Number(process.env.SMTP_PORT || 587);
  const user = String(process.env.SMTP_USER || '').trim();
  const rawPass = String(process.env.SMTP_PASS || '').trim();
  // Google hiển thị App Password có dấu cách (vd: "abcd efgh ijkl mnop") -> tự loại bỏ khoảng trắng cho Gmail
  const pass = host.toLowerCase().includes('gmail.com') ? rawPass.replace(/\s+/g, '') : rawPass;
  const rawFrom = String(process.env.SMTP_FROM || '').trim();
  const isLocalMailpit = !host || host === 'mailpit' || host === 'localhost' || host === '127.0.0.1';
  const from =
    !isLocalMailpit && user && (!rawFrom || rawFrom.includes('@atelier.local'))
      ? `"ATELIER Fashion" <${user}>`
      : rawFrom || '"ATELIER Fashion" <no-reply@atelier.local>';

  return {
    host,
    port,
    user,
    pass,
    from,
    isLocalMailpit,
    demoRedirect: String(process.env.SMTP_DEMO_REDIRECT || '').trim(),
  };
}

function createTransporter() {
  const cfg = getSmtpConfig();
  if (!cfg.host) return null;
  return nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.port === 465,
    ...(cfg.port === 587 && !cfg.isLocalMailpit ? { requireTLS: true } : {}),
    ...(cfg.user && cfg.pass ? { auth: { user: cfg.user, pass: cfg.pass } } : {}),
  });
}

/**
 * Nếu đang dùng SMTP thật (VD: Gmail) mà đặt hàng bằng tài khoản demo `@shop.com`,
 * tự động chuyển hướng về `SMTP_DEMO_REDIRECT` (hoặc `SMTP_USER`) để không bị lỗi bounce domain giả.
 */
function resolveRecipient(email) {
  const cfg = getSmtpConfig();
  const clean = String(email || '').trim();
  if (!cfg.isLocalMailpit && clean.toLowerCase().endsWith('@shop.com')) {
    return cfg.demoRedirect || cfg.user || clean;
  }
  return clean;
}

function buildEmailTemplate(event) {
  const code = event.orderCode || String(event.orderId || '').slice(0, 8).toUpperCase();
  const itemsRows = (event.items || [])
    .map(
      (it) =>
        `<tr>
          <td style="padding:8px 0;border-bottom:1px solid #e5e7eb">${it.productName} <span style="color:#6b7280">(${it.color} / ${it.size}) × ${it.quantity}</span></td>
          <td style="padding:8px 0;border-bottom:1px solid #e5e7eb;text-align:right;font-weight:600">${money(Number(it.unitPrice || it.price || 0) * Number(it.quantity || 1))}</td>
        </tr>`,
    )
    .join('');

  const itemsTable = itemsRows
    ? `<table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:14px">${itemsRows}
         <tr><td style="padding-top:10px;font-weight:700">Tổng thanh toán</td><td style="padding-top:10px;text-align:right;font-weight:700;font-size:16px">${money(event.total)}</td></tr>
       </table>`
    : '';

  const templates = {
    'order.created': {
      subject: `[ATELIER] Đã tiếp nhận đơn hàng #${code}`,
      heading: 'Cảm ơn bạn đã đặt hàng tại ATELIER',
      lead: `Đơn hàng <b>#${code}</b> của bạn đã được ghi nhận và đang chờ xác nhận. Phương thức thanh toán: <b>${event.paymentMethod || 'COD'}</b>.`,
    },
    'order.confirmed': {
      subject: `[ATELIER] Hóa đơn xác nhận đơn hàng #${code}`,
      heading: 'Đơn hàng của bạn đã được xác nhận',
      lead: `Đơn hàng <b>#${code}</b> đã được xác nhận và tồn kho đã được xuất chuẩn bị đóng gói giao đến <b>${event.shippingAddress || 'địa chỉ của bạn'}</b>.`,
    },
    'order.shipping': {
      subject: `[ATELIER] Đơn hàng #${code} đang được giao đến bạn`,
      heading: 'Đơn hàng đang trên đường giao',
      lead: `Đơn vị vận chuyển đã nhận kiện hàng <b>#${code}</b>. Vui lòng giữ liên lạc qua số điện thoại nhận hàng.`,
    },
    'order.completed': {
      subject: `[ATELIER] Giao hàng thành công đơn #${code}`,
      heading: 'Đơn hàng đã hoàn tất',
      lead: `Cảm ơn bạn đã đồng hành cùng ATELIER. Đơn hàng <b>#${code}</b> đã được giao thành công.`,
    },
    'order.cancelled': {
      subject: `[ATELIER] Thông báo hủy đơn hàng #${code}`,
      heading: 'Đơn hàng đã được hủy',
      lead: `Đơn hàng <b>#${code}</b> đã chuyển sang trạng thái Đã hủy. Lý do: <i>${event.reason || 'Theo yêu cầu'}</i>.`,
    },
    'payment.success': {
      subject: `[ATELIER] Biên lai thanh toán VNPay thành công — Đơn #${code}`,
      heading: 'Thanh toán trực tuyến thành công',
      lead: `ATELIER đã nhận khoản thanh toán <b>${money(event.amount)}</b> qua cổng VNPAY (Mã GD: <b>${event.transactionNo || event.txnRef}</b>, Ngân hàng: <b>${event.bankCode || 'VNPAY'}</b>).`,
    },
    'payment.refunded': {
      subject: `[ATELIER] Xác nhận hoàn tiền đơn hàng #${code}`,
      heading: 'Đã ghi nhận hoàn tiền giao dịch',
      lead: `Khoản thanh toán <b>${money(event.amount)}</b> của đơn hàng <b>#${code}</b> đã được chuyển sang trạng thái Hoàn tiền.`,
    },
    'smtp.test': {
      subject: '[ATELIER] Kiểm tra kết nối gửi Email SMTP thành công',
      heading: 'Cấu hình SMTP hoạt động chính xác!',
      lead: 'Nếu bạn nhận được email này, Payment & Notification Service đã kết nối thành công tới máy chủ SMTP của bạn và sẵn sàng gửi hóa đơn tự động.',
    },
  };

  const tpl = templates[event.event];
  if (!tpl) return null;

  const html = `
    <div style="max-width:600px;margin:0 auto;font-family:Inter,Arial,sans-serif;color:#111827;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden">
      <div style="background:#111827;color:#ffffff;padding:22px 28px;letter-spacing:.14em;font-weight:700;font-size:18px">ATELIER.</div>
      <div style="padding:28px">
        <h2 style="margin:0 0 10px;font-size:20px">${tpl.heading}</h2>
        <p style="margin:0 0 16px;color:#374151;line-height:1.6">${tpl.lead}</p>
        ${itemsTable}
        <p style="margin:20px 0 0;font-size:12px;color:#6b7280">Email tự động từ Hệ thống Thời trang ATELIER SOA Microservices.</p>
      </div>
    </div>
  `;

  return { subject: tpl.subject, html };
}

module.exports = { getSmtpConfig, createTransporter, resolveRecipient, buildEmailTemplate };
