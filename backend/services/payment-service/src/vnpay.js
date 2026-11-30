'use strict';

const { createHmac } = require('crypto');

const VNPAY_MESSAGES = {
  '00': 'Giao dịch thanh toán VNPay thành công',
  '07': 'Trừ tiền thành công nhưng giao dịch bị nghi ngờ',
  '09': 'Thẻ/Tài khoản chưa đăng ký dịch vụ InternetBanking',
  '10': 'Xác thực thông tin thẻ/tài khoản không đúng quá 3 lần',
  '11': 'Đã hết hạn chờ thanh toán',
  '12': 'Thẻ/Tài khoản của quý khách bị khóa',
  '13': 'Nhập sai mật khẩu xác thực giao dịch (OTP)',
  '24': 'Khách hàng đã hủy giao dịch thanh toán',
  '51': 'Tài khoản không đủ số dư để thực hiện giao dịch',
  '65': 'Tài khoản đã vượt quá hạn mức giao dịch trong ngày',
  '75': 'Ngân hàng thanh toán đang bảo trì',
  '99': 'Lỗi không xác định từ cổng thanh toán',
};

function hasExternalVnpay() {
  return Boolean(
    String(process.env.VNPAY_TMN_CODE || '').trim() &&
      String(process.env.VNPAY_HASH_SECRET || '').trim(),
  );
}

function getVietQrConfig() {
  const bankBin = String(process.env.VIETQR_BANK_BIN || '').trim();
  const accountNo = String(process.env.VIETQR_ACCOUNT_NO || '').trim();
  const accountName = String(process.env.VIETQR_ACCOUNT_NAME || '').trim();
  const configured = /^\d{6}$/.test(bankBin) && /^[A-Za-z0-9]{6,22}$/.test(accountNo) && Boolean(accountName);
  return { bankBin, accountNo, accountName, configured };
}

function buildVietQrImageUrl({ amountVnd, transferContent }) {
  const qr = getVietQrConfig();
  if (qr.configured) {
    const url = new URL(`https://img.vietqr.io/image/${qr.bankBin}-${qr.accountNo}-compact2.png`);
    url.searchParams.set('amount', String(Math.round(Number(amountVnd) || 0)));
    url.searchParams.set('addInfo', transferContent);
    url.searchParams.set('accountName', qr.accountName);
    return { url: url.toString(), configured: true, ...qr };
  }
  // Khi chưa điền VIETQR_* trong .env, sinh mã QR demo chuẩn VietQR NCB để giao diện luôn có QR trực quan
  const demoUrl = new URL('https://img.vietqr.io/image/970419-000123456789-compact2.png');
  demoUrl.searchParams.set('amount', String(Math.round(Number(amountVnd) || 0)));
  demoUrl.searchParams.set('addInfo', transferContent);
  demoUrl.searchParams.set('accountName', 'ATELIER DEMO SANDBOX');
  return {
    url: demoUrl.toString(),
    configured: false,
    bankBin: '970419 (NCB Demo)',
    accountNo: '000123456789',
    accountName: 'ATELIER DEMO SANDBOX',
  };
}

function getSigningCredentials() {
  if (hasExternalVnpay()) {
    return {
      mode: 'sandbox',
      tmnCode: process.env.VNPAY_TMN_CODE.trim(),
      hashSecret: process.env.VNPAY_HASH_SECRET.trim(),
      gatewayUrl: (process.env.VNPAY_URL || 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html').trim(),
    };
  }
  return {
    mode: 'simulator',
    tmnCode: 'ATELIER1',
    hashSecret: process.env.VNPAY_SIMULATOR_SECRET || process.env.INTERNAL_SECRET || 'atelier_vnpay_sandbox_secret',
    gatewayUrl: '/api/payments/vnpay/sandbox',
  };
}

/** Mã hóa chuẩn VNPay 2.1.0 (sắp xếp key tăng dần, khoảng trắng chuyển thành '+'). */
function encodeVnpValue(val) {
  return encodeURIComponent(String(val)).replace(/%20/g, '+');
}

function buildSignData(params) {
  return Object.keys(params)
    .filter(
      (k) =>
        k.startsWith('vnp_') &&
        k !== 'vnp_SecureHash' &&
        k !== 'vnp_SecureHashType' &&
        params[k] !== '' &&
        params[k] !== undefined &&
        params[k] !== null,
    )
    .sort()
    .map((k) => `${encodeURIComponent(k)}=${encodeVnpValue(params[k])}`)
    .join('&');
}

function signParams(params, secret) {
  const signData = buildSignData(params);
  return createHmac('sha512', secret).update(Buffer.from(signData, 'utf-8')).digest('hex');
}

function formatVnpDate(date = new Date()) {
  const vn = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return (
    vn.getUTCFullYear() +
    pad(vn.getUTCMonth() + 1) +
    pad(vn.getUTCDate()) +
    pad(vn.getUTCHours()) +
    pad(vn.getUTCMinutes()) +
    pad(vn.getUTCSeconds())
  );
}

/** VNPay Sandbox 2.1.0 bắt buộc vnp_IpAddr ở định dạng IPv4 (từ chối IPv6 ::ffff:...). */
function normalizeIpv4(rawIp) {
  const cleaned = String(rawIp || '')
    .replace(/^::ffff:/i, '')
    .trim();
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(cleaned) ? cleaned : '127.0.0.1';
}

function createPaymentUrl({ txnRef, amount, orderCode, bankCode, returnUrl, ipAddr }) {
  const creds = getSigningCredentials();
  const now = new Date();
  const expire = new Date(now.getTime() + 15 * 60 * 1000);
  const params = {
    vnp_Version: '2.1.0',
    vnp_Command: 'pay',
    vnp_TmnCode: creds.tmnCode,
    vnp_Locale: 'vn',
    vnp_CurrCode: 'VND',
    vnp_TxnRef: txnRef,
    vnp_OrderInfo: `Thanh toan don hang ${orderCode}`,
    vnp_OrderType: 'other',
    vnp_Amount: String(Math.round(Number(amount)) * 100),
    vnp_ReturnUrl: returnUrl,
    vnp_IpAddr: normalizeIpv4(ipAddr),
    vnp_CreateDate: formatVnpDate(now),
    vnp_ExpireDate: formatVnpDate(expire),
  };
  if (bankCode) params.vnp_BankCode = bankCode;

  const secureHash = signParams(params, creds.hashSecret);
  const query = `${buildSignData(params)}&vnp_SecureHash=${secureHash}`;
  return {
    paymentUrl: `${creds.gatewayUrl}?${query}`,
    mode: creds.mode,
  };
}

function verifyReturnQuery(query) {
  const creds = getSigningCredentials();
  const receivedHash = String(query.vnp_SecureHash || '').toLowerCase();
  if (!receivedHash) return { valid: false };
  const expected = signParams(query, creds.hashSecret).toLowerCase();
  return {
    valid: receivedHash === expected,
    responseCode: String(query.vnp_ResponseCode || '99'),
    message: VNPAY_MESSAGES[String(query.vnp_ResponseCode || '99')] || VNPAY_MESSAGES['99'],
  };
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderSandboxHtml(query) {
  const amountVnd = Math.round(Number(query.vnp_Amount || 0) / 100);
  const formattedAmount = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(amountVnd);
  const transferContent = `ATELIER ${String(query.vnp_TxnRef || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 14)}`;
  const qrInfo = buildVietQrImageUrl({ amountVnd, transferContent });
  const preferQr = String(query.vnp_BankCode || '').toUpperCase() === 'VNPAYQR';

  const hiddenInputs = Object.entries(query)
    .filter(([k]) => k.startsWith('vnp_'))
    .map(([k, v]) => `<input type="hidden" name="${escapeHtml(k)}" value="${escapeHtml(v)}" />`)
    .join('\n');

  return `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Cổng thanh toán VNPAY Sandbox & VietQR</title>
  <style>
    *{box-sizing:border-box;font-family:Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}
    body{margin:0;min-height:100vh;background:linear-gradient(135deg,#0b2240 0%,#123766 100%);display:flex;align-items:center;justify-content:center;padding:20px;color:#0f172a}
    .card{width:100%;max-width:820px;background:#fff;border-radius:16px;box-shadow:0 25px 60px rgba(0,0,0,.35);overflow:hidden;display:grid;grid-template-columns:280px 1fr}
    @media(max-width:720px){.card{grid-template-columns:1fr}}
    .summary{background:#f8fafc;padding:26px;border-right:1px solid #e2e8f0}
    .brand{display:flex;align-items:center;gap:8px;font-weight:800;font-size:20px;letter-spacing:-.02em;margin-bottom:22px}
    .brand .vn{color:#dc2626}.brand .pay{color:#0284c7}
    .tag{display:inline-block;padding:3px 8px;border-radius:999px;background:#dbeafe;color:#1d4ed8;font-size:11px;font-weight:600}
    .meta{margin-top:16px;font-size:13px;color:#64748b}
    .meta b{display:block;color:#0f172a;font-size:14px;margin-top:3px;word-break:break-word}
    .amount{font-size:24px!important;color:#0284c7!important;font-weight:800}
    .form-pane{padding:26px}
    .tabs{display:grid;grid-columns:1fr 1fr;grid-template-columns:1fr 1fr;gap:8px;background:#f1f5f9;padding:5px;border-radius:10px;margin-bottom:18px}
    .tab-btn{padding:9px 12px;border:none;border-radius:7px;background:transparent;font-weight:600;font-size:13px;color:#475569;cursor:pointer}
    .tab-btn.active{background:#fff;color:#0284c7;box-shadow:0 1px 3px rgba(0,0,0,.08)}
    h1{margin:0 0 6px;font-size:18px}
    p.sub{margin:0 0 16px;font-size:13px;color:#64748b}
    label{display:block;font-size:12px;font-weight:600;color:#334155;margin-bottom:11px}
    select,input{width:100%;margin-top:5px;padding:9px 12px;border:1px solid #cbd5e1;border-radius:8px;font-size:14px}
    .qr-wrap{text-align:center;padding:12px;border:1px dashed #cbd5e1;border-radius:12px;background:#f8fafc;margin-bottom:14px}
    .qr-wrap img{max-width:230px;width:100%;height:auto;border-radius:8px;background:#fff;padding:6px;border:1px solid #e2e8f0}
    .qr-note{font-size:12px;color:#475569;margin-top:8px;line-height:1.5}
    .hint{background:#f0f9ff;border:1px solid #bae6fd;border-radius:8px;padding:10px 12px;font-size:12px;color:#0369a1;margin:12px 0 18px;line-height:1.5}
    .actions{display:flex;gap:10px;flex-wrap:wrap}
    button.act{flex:1;min-width:170px;padding:12px 16px;border-radius:8px;font-weight:600;font-size:14px;cursor:pointer;border:none;transition:.15s}
    .btn-pay{background:#0284c7;color:#fff}.btn-pay:hover{background:#0369a1}
    .btn-cancel{background:#f1f5f9;color:#334155;border:1px solid #cbd5e1}.btn-cancel:hover{background:#e2e8f0}
    .hidden{display:none}
  </style>
</head>
<body>
  <div class="card">
    <aside class="summary">
      <div class="brand"><span class="vn">VN</span><span class="pay">PAY</span> <span class="tag">SANDBOX 2.1</span></div>
      <div class="meta">Đơn vị chấp nhận thanh toán<b>ATELIER FASHION STORE</b></div>
      <div class="meta">Mã tham chiếu giao dịch<b>${escapeHtml(query.vnp_TxnRef)}</b></div>
      <div class="meta">Nội dung thanh toán<b>${escapeHtml(query.vnp_OrderInfo)}</b></div>
      <div class="meta">Số tiền thanh toán<b class="amount">${escapeHtml(formattedAmount)}</b></div>
    </aside>
    <section class="form-pane">
      <div class="tabs">
        <button type="button" id="tab-card" class="tab-btn ${preferQr ? '' : 'active'}" onclick="switchTab('card')">Thẻ ATM / Ngân hàng</button>
        <button type="button" id="tab-qr" class="tab-btn ${preferQr ? 'active' : ''}" onclick="switchTab('qr')">Quét mã QR (VietQR)</button>
      </div>

      <form method="POST" action="/api/payments/vnpay/sandbox/complete">
        ${hiddenInputs}
        <div id="pane-card" class="${preferQr ? 'hidden' : ''}">
          <h1>Thanh toán thẻ nội địa Sandbox</h1>
          <p class="sub">Thông tin thẻ kiểm thử chuẩn VNPAY Sandbox đã được điền sẵn để demo nhanh.</p>
          <label>Ngân hàng thanh toán
            <select name="selectedBank" id="bank-select">
              <option value="${escapeHtml(query.vnp_BankCode || 'NCB')}">${escapeHtml(query.vnp_BankCode || 'NCB')} — Ngân hàng NCB (Thẻ test chuẩn VNPAY)</option>
              <option value="VCB">VCB — Vietcombank</option>
              <option value="TCB">TCB — Techcombank</option>
              <option value="MB">MB — MBBank</option>
              <option value="VNPAYQR">VNPAYQR — Cổng quét mã QR</option>
            </select>
          </label>
          <label>Số thẻ Sandbox<input type="text" value="9704198526191432198" readonly /></label>
          <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px">
            <label>Chủ thẻ<input type="text" value="NGUYEN VAN A" readonly /></label>
            <label>Ngày phát hành<input type="text" value="07/15" readonly /></label>
            <label>Mã OTP<input type="text" value="123456" readonly /></label>
          </div>
        </div>

        <div id="pane-qr" class="${preferQr ? '' : 'hidden'}">
          <h1>Quét mã QR chuyển khoản (${qrInfo.configured ? 'Tài khoản VietQR đã cấu hình' : 'Chế độ QR Demo'})</h1>
          <p class="sub">Mở ứng dụng ngân hàng quét mã QR tự động điền đúng số tiền và nội dung đơn hàng.</p>
          <div class="qr-wrap">
            <img src="${escapeHtml(qrInfo.url)}" alt="Mã QR thanh toán ${escapeHtml(formattedAmount)}" />
            <div class="qr-note">
              Chủ TK: <b>${escapeHtml(qrInfo.accountName)}</b> · STK: <b>${escapeHtml(qrInfo.accountNo)}</b><br/>
              Nội dung CK: <b>${escapeHtml(transferContent)}</b>
              ${qrInfo.configured ? '' : '<br/><span style="color:#0284c7">(Điền VIETQR_BANK_BIN, VIETQR_ACCOUNT_NO, VIETQR_ACCOUNT_NAME trong .env nếu muốn hiện QR tài khoản cá nhân)</span>'}
            </div>
          </div>
        </div>

        <div class="hint">Khi bấm xác nhận, cổng sẽ ký tham số trả về bằng <b>HMAC-SHA512 (vnp_SecureHash)</b> và chuyển hướng về ứng dụng để xác thực chữ ký. (Muốn chuyển sang cổng <b>sandbox.vnpayment.vn</b> thật, điền <code>VNPAY_TMN_CODE</code> &amp; <code>VNPAY_HASH_SECRET</code> vào <code>.env</code>).</div>
        <div class="actions">
          <button class="act btn-pay" type="submit" name="outcome" value="00">Xác nhận thanh toán (00)</button>
          <button class="act btn-cancel" type="submit" name="outcome" value="24">Hủy giao dịch (24)</button>
        </div>
      </form>
    </section>
  </div>
  <script>
    function switchTab(mode) {
      var isQr = mode === 'qr';
      document.getElementById('pane-card').className = isQr ? 'hidden' : '';
      document.getElementById('pane-qr').className = isQr ? '' : 'hidden';
      document.getElementById('tab-card').className = 'tab-btn' + (isQr ? '' : ' active');
      document.getElementById('tab-qr').className = 'tab-btn' + (isQr ? ' active' : '');
      if (isQr) document.getElementById('bank-select').value = 'VNPAYQR';
    }
  </script>
</body>
</html>`;
}

module.exports = {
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
};
