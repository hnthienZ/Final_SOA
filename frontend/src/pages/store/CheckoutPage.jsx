import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CreditCard, MapPin, Plus, ShieldCheck, Truck } from 'lucide-react';
import { orderApi, paymentApi, userApi } from '../../api/services.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useCart } from '../../context/CartContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import Badge from '../../components/ui/Badge.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import Spinner from '../../components/ui/Spinner.jsx';
import {
  FALLBACK_IMAGE,
  FREE_SHIPPING_THRESHOLD,
  PHONE_PATTERN,
  STANDARD_SHIPPING_FEE,
  formatMoney,
} from '../../utils/format.js';

const VNPAY_BANKS = [
  { code: '', label: 'Tất cả phương thức tại cổng VNPay (Khuyên dùng)' },
  { code: 'NCB', label: 'Ngân hàng NCB (Thẻ ATM nội địa Sandbox)' },
  { code: 'VNPAYQR', label: 'Quét mã VNPAY-QR trên ứng dụng ngân hàng' },
  { code: 'VIETCOMBANK', label: 'Ngân hàng Vietcombank' },
  { code: 'INTCARD', label: 'Thẻ thanh toán quốc tế (Visa / MasterCard / JCB)' },
];

export default function CheckoutPage() {
  const { user } = useAuth();
  const { cart, loading: cartLoading, reset: resetCart } = useCart();
  const toast = useToast();
  const navigate = useNavigate();

  const [addresses, setAddresses] = useState([]);
  const [loadingAddr, setLoadingAddr] = useState(true);
  const [addressMode, setAddressMode] = useState('saved'); // 'saved' | 'new'
  const [selectedAddressId, setSelectedAddressId] = useState(null);

  const [newAddress, setNewAddress] = useState({
    recipient: user?.name || '',
    phone: user?.phone || '',
    line: '',
    saveToBook: true,
  });
  const [errors, setErrors] = useState({});
  const [note, setNote] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('COD');
  const [bankCode, setBankCode] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setLoadingAddr(true);
    userApi
      .addresses()
      .then((list) => {
        const arr = Array.isArray(list) ? list : [];
        setAddresses(arr);
        if (arr.length > 0) {
          const def = arr.find((a) => a.isDefault) || arr[0];
          setSelectedAddressId(def.id);
          setAddressMode('saved');
        } else {
          setAddressMode('new');
        }
      })
      .catch(() => {
        setAddressMode('new');
      })
      .finally(() => setLoadingAddr(false));
  }, []);

  const items = cart?.items || [];
  const subtotal =
    cart?.subtotal ??
    items.reduce((sum, it) => sum + Number(it.price || 0) * Number(it.quantity || 0), 0);
  const shippingFee =
    items.length === 0
      ? 0
      : cart?.shippingFee ?? (subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : STANDARD_SHIPPING_FEE);
  const total = cart?.total ?? subtotal + shippingFee;

  const validateShipping = () => {
    if (addressMode === 'saved') {
      const chosen = addresses.find((a) => a.id === selectedAddressId);
      if (!chosen) {
        toast.error('Vui lòng chọn địa chỉ giao hàng.');
        return null;
      }
      return {
        recipient: chosen.recipient,
        phone: chosen.phone,
        line: chosen.line,
      };
    }

    const nextErr = {};
    if (!newAddress.recipient.trim()) nextErr.recipient = 'Vui lòng nhập họ tên người nhận.';
    if (!PHONE_PATTERN.test(newAddress.phone.trim())) {
      nextErr.phone = 'Số điện thoại không hợp lệ (gồm 10–11 chữ số, bắt đầu bằng 0 hoặc +84).';
    }
    if (newAddress.line.trim().length < 8) {
      nextErr.line = 'Vui lòng nhập địa chỉ chi tiết (số nhà, đường, phường/xã, quận/huyện, tỉnh/thành).';
    }
    setErrors(nextErr);
    if (Object.keys(nextErr).length > 0) return null;

    return {
      recipient: newAddress.recipient.trim(),
      phone: newAddress.phone.trim(),
      line: newAddress.line.trim(),
    };
  };

  const handlePlaceOrder = async (event) => {
    event.preventDefault();
    if (items.length === 0) return;

    const shipping = validateShipping();
    if (!shipping) return;

    setSubmitting(true);
    try {
      if (addressMode === 'new' && newAddress.saveToBook) {
        await userApi
          .createAddress({
            ...shipping,
            isDefault: addresses.length === 0,
          })
          .catch(() => {});
      }

      const order = await orderApi.create({
        shipping,
        paymentMethod,
        note: note.trim() || undefined,
      });

      resetCart();

      if (paymentMethod === 'VNPAY') {
        toast.info('Đang chuyển hướng tới cổng thanh toán VNPay...');
        const vnpRes = await paymentApi.createVnpay(order.id, bankCode || undefined);
        if (vnpRes?.paymentUrl) {
          window.location.href = vnpRes.paymentUrl;
          return;
        }
      }

      toast.success(`Đặt hàng thành công! Mã đơn: ${order.code || order.id}`);
      navigate(`/orders/${order.id}`, { replace: true });
    } catch (err) {
      toast.error(err.message || 'Không thể tạo đơn hàng. Vui lòng thử lại.');
    } finally {
      setSubmitting(false);
    }
  };

  if (cartLoading || loadingAddr) {
    return <Spinner label="Đang chuẩn bị thông tin thanh toán..." />;
  }

  if (items.length === 0 && !submitting) {
    return (
      <div className="container page-section">
        <EmptyState
          title="Chưa có sản phẩm để thanh toán"
          description="Giỏ hàng của bạn đang trống. Hãy chọn sản phẩm trước khi tiến hành đặt hàng."
          action={
            <Link to="/shop" className="btn btn--primary">
              Quay lại cửa hàng
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="container page-section">
      <div className="page-header">
        <h1 className="page-header__title">Thanh toán &amp; Đặt hàng</h1>
        <p className="page-header__sub">
          Kiểm tra địa chỉ nhận hàng và lựa chọn phương thức thanh toán phù hợp.
        </p>
      </div>

      <form className="two-col-layout" onSubmit={handlePlaceOrder} noValidate>
        <div>
          {/* 1. Shipping Address */}
          <section className="checkout-block">
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: '1rem',
                gap: '0.75rem',
                flexWrap: 'wrap',
              }}
            >
              <h2 className="checkout-block__title" style={{ marginBottom: 0 }}>
                <MapPin size={18} aria-hidden="true" />
                Địa chỉ giao nhận
              </h2>

              {addresses.length > 0 && (
                <div style={{ display: 'flex', gap: '0.4rem' }}>
                  <button
                    type="button"
                    className={`btn btn--sm ${
                      addressMode === 'saved' ? 'btn--primary' : 'btn--outline'
                    }`}
                    onClick={() => setAddressMode('saved')}
                  >
                    Sổ địa chỉ ({addresses.length})
                  </button>
                  <button
                    type="button"
                    className={`btn btn--sm ${
                      addressMode === 'new' ? 'btn--primary' : 'btn--outline'
                    }`}
                    onClick={() => setAddressMode('new')}
                  >
                    <Plus size={14} />
                    Địa chỉ mới
                  </button>
                </div>
              )}
            </div>

            {addressMode === 'saved' && addresses.length > 0 ? (
              <div className="address-grid">
                {addresses.map((addr) => {
                  const active = selectedAddressId === addr.id;
                  return (
                    <label
                      key={addr.id}
                      className={`radio-card ${active ? 'radio-card--active' : ''}`}
                    >
                      <input
                        type="radio"
                        name="savedAddress"
                        checked={active}
                        onChange={() => setSelectedAddressId(addr.id)}
                        style={{ marginTop: 4, accentColor: 'var(--accent-primary)' }}
                      />
                      <div style={{ flex: 1 }}>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.45rem',
                            fontWeight: 600,
                            marginBottom: 4,
                          }}
                        >
                          <span>{addr.recipient}</span>
                          {addr.isDefault && <Badge tone="info">Mặc định</Badge>}
                        </div>
                        <div style={{ fontSize: '0.83rem', color: 'var(--text-secondary)' }}>
                          {addr.phone}
                        </div>
                        <div
                          style={{
                            fontSize: '0.83rem',
                            color: 'var(--text-muted)',
                            marginTop: 4,
                          }}
                        >
                          {addr.line}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            ) : (
              <div className="form-stack">
                <div className="form-grid-2">
                  <div className="field">
                    <label className="field__label" htmlFor="ship-recipient">
                      Họ và tên người nhận *
                    </label>
                    <input
                      id="ship-recipient"
                      className={`input ${errors.recipient ? 'input--invalid' : ''}`}
                      placeholder="Nguyễn Văn A"
                      value={newAddress.recipient}
                      onChange={(e) => {
                        setNewAddress((s) => ({ ...s, recipient: e.target.value }));
                        setErrors((er) => ({ ...er, recipient: '' }));
                      }}
                    />
                    {errors.recipient && <span className="field__error">{errors.recipient}</span>}
                  </div>

                  <div className="field">
                    <label className="field__label" htmlFor="ship-phone">
                      Số điện thoại *
                    </label>
                    <input
                      id="ship-phone"
                      type="tel"
                      className={`input ${errors.phone ? 'input--invalid' : ''}`}
                      placeholder="0901234567"
                      value={newAddress.phone}
                      onChange={(e) => {
                        setNewAddress((s) => ({ ...s, phone: e.target.value }));
                        setErrors((er) => ({ ...er, phone: '' }));
                      }}
                    />
                    {errors.phone && <span className="field__error">{errors.phone}</span>}
                  </div>
                </div>

                <div className="field">
                  <label className="field__label" htmlFor="ship-line">
                    Địa chỉ nhận hàng chi tiết *
                  </label>
                  <input
                    id="ship-line"
                    className={`input ${errors.line ? 'input--invalid' : ''}`}
                    placeholder="Số nhà, tên đường, phường/xã, quận/huyện, tỉnh/thành phố"
                    value={newAddress.line}
                    onChange={(e) => {
                      setNewAddress((s) => ({ ...s, line: e.target.value }));
                      setErrors((er) => ({ ...er, line: '' }));
                    }}
                  />
                  {errors.line && <span className="field__error">{errors.line}</span>}
                </div>

                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={newAddress.saveToBook}
                    onChange={(e) =>
                      setNewAddress((s) => ({ ...s, saveToBook: e.target.checked }))
                    }
                  />
                  <span>Lưu địa chỉ này vào sổ địa chỉ của tôi</span>
                </label>
              </div>
            )}
          </section>

          {/* 2. Payment Method */}
          <section className="checkout-block">
            <h2 className="checkout-block__title">
              <CreditCard size={18} aria-hidden="true" />
              Phương thức thanh toán
            </h2>

            <div className="payment-options">
              <label
                className={`radio-card ${paymentMethod === 'COD' ? 'radio-card--active' : ''}`}
              >
                <input
                  type="radio"
                  name="paymentMethod"
                  value="COD"
                  checked={paymentMethod === 'COD'}
                  onChange={() => setPaymentMethod('COD')}
                  style={{ marginTop: 4, accentColor: 'var(--accent-primary)' }}
                />
                <div>
                  <div style={{ fontWeight: 600 }}>Thanh toán khi nhận hàng (COD)</div>
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: 2 }}>
                    Kiểm tra sản phẩm và thanh toán tiền mặt trực tiếp cho nhân viên giao vận.
                  </div>
                </div>
              </label>

              <label
                className={`radio-card ${paymentMethod === 'VNPAY' ? 'radio-card--active' : ''}`}
              >
                <input
                  type="radio"
                  name="paymentMethod"
                  value="VNPAY"
                  checked={paymentMethod === 'VNPAY'}
                  onChange={() => setPaymentMethod('VNPAY')}
                  style={{ marginTop: 4, accentColor: 'var(--accent-primary)' }}
                />
                <div style={{ flex: 1 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.5rem',
                      fontWeight: 600,
                    }}
                  >
                    <span>Cổng thanh toán trực tuyến VNPay</span>
                    <Badge tone="primary">ATM · QR · Quốc tế</Badge>
                  </div>
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: 2 }}>
                    Chuyển hướng an toàn tới cổng VNPay Sandbox. Đơn hàng tự động xác nhận ngay khi
                    thanh toán thành công.
                  </div>

                  {paymentMethod === 'VNPAY' && (
                    <div
                      className="vnpay-bank-box"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <label className="field__label" htmlFor="vnpay-bank" style={{ marginBottom: 6 }}>
                        Ngân hàng / Kênh thanh toán VNPay (tùy chọn)
                      </label>
                      <select
                        id="vnpay-bank"
                        className="select"
                        value={bankCode}
                        onChange={(e) => setBankCode(e.target.value)}
                      >
                        {VNPAY_BANKS.map((b) => (
                          <option key={b.code || 'all'} value={b.code}>
                            {b.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              </label>
            </div>
          </section>

          {/* 3. Order Note */}
          <section className="checkout-block">
            <div className="field">
              <label className="field__label" htmlFor="order-note">
                Ghi chú đơn hàng (tùy chọn)
              </label>
              <textarea
                id="order-note"
                className="input"
                rows={3}
                placeholder="Ví dụ: Giao trong giờ hành chính, gọi trước khi giao 15 phút..."
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </div>
          </section>
        </div>

        {/* Order Summary Sidebar */}
        <aside className="summary-card">
          <h2 className="summary-card__title">Đơn hàng ({cart.count || items.length})</h2>

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '0.85rem',
              maxHeight: 300,
              overflowY: 'auto',
              paddingBottom: '1rem',
              marginBottom: '0.75rem',
              borderBottom: '1px solid var(--border-subtle)',
            }}
          >
            {items.map((item) => (
              <div
                key={item.key || `${item.productId}|${item.size}|${item.color}`}
                style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}
              >
                <img
                  src={item.image || FALLBACK_IMAGE}
                  alt={item.name}
                  style={{
                    width: 48,
                    height: 62,
                    borderRadius: 4,
                    objectFit: 'cover',
                    background: '#efede8',
                    flexShrink: 0,
                  }}
                  onError={(e) => {
                    e.currentTarget.src = FALLBACK_IMAGE;
                  }}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: '0.85rem',
                      fontWeight: 600,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {item.name}
                  </div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                    {item.color} · Size {item.size} × {item.quantity}
                  </div>
                </div>
                <div style={{ fontSize: '0.85rem', fontWeight: 600 }}>
                  {formatMoney(item.lineTotal ?? item.price * item.quantity)}
                </div>
              </div>
            ))}
          </div>

          <div className="summary-row">
            <span>Tạm tính</span>
            <span>{formatMoney(subtotal)}</span>
          </div>
          <div className="summary-row">
            <span>Phí vận chuyển</span>
            <span>{shippingFee === 0 ? 'Miễn phí' : formatMoney(shippingFee)}</span>
          </div>
          <div className="summary-row summary-row--total">
            <span>Tổng cộng</span>
            <span>{formatMoney(total)}</span>
          </div>

          <button
            type="submit"
            className="btn btn--primary btn--lg btn--block btn--editorial"
            style={{ marginTop: '1.25rem' }}
            disabled={submitting}
          >
            {submitting
              ? 'Đang xử lý đơn hàng...'
              : paymentMethod === 'VNPAY'
                ? 'Đặt hàng & Thanh toán VNPay'
                : 'Hoàn tất đặt hàng'}
          </button>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.45rem',
              fontSize: '0.76rem',
              color: 'var(--text-muted)',
              marginTop: '0.85rem',
            }}
          >
            <ShieldCheck size={14} />
            <span>Tồn kho được giữ chỗ tự động ngay khi tạo đơn</span>
          </div>
        </aside>
      </form>
    </div>
  );
}
