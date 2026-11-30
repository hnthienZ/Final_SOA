import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CreditCard, MapPin, Package, XCircle } from 'lucide-react';
import { orderApi, paymentApi } from '../../api/services.js';
import OrderTimeline from '../../components/store/OrderTimeline.jsx';
import Badge from '../../components/ui/Badge.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import Spinner from '../../components/ui/Spinner.jsx';
import { useConfirm } from '../../context/ConfirmContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import {
  FALLBACK_IMAGE,
  ORDER_STATUS,
  PAYMENT_METHOD,
  PAYMENT_STATUS,
  formatDate,
  formatMoney,
} from '../../utils/format.js';

export default function OrderDetailPage() {
  const { id } = useParams();
  const confirm = useConfirm();
  const toast = useToast();

  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await orderApi.get(id);
      setOrder(data);
    } catch (err) {
      setError(err.message || 'Không tìm thấy đơn hàng.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCancelOrder = async () => {
    const res = await confirm({
      title: 'Hủy đơn hàng',
      message: 'Đơn hàng đang chờ xác nhận. Vui lòng nhập lý do hủy (tùy chọn):',
      confirmText: 'Xác nhận hủy đơn',
      danger: true,
      input: {
        label: 'Lý do hủy đơn',
        placeholder: 'Ví dụ: Muốn đổi kích cỡ / Thay đổi địa chỉ nhận hàng...',
        required: false,
      },
    });

    if (!res?.confirmed) return;

    setBusy(true);
    try {
      const updated = await orderApi.cancel(order.id, res.value || undefined);
      setOrder(updated);
      toast.success('Đã hủy đơn hàng thành công. Hệ thống đã hoàn trả giữ chỗ tồn kho.');
    } catch (err) {
      toast.error(err.message || 'Không thể hủy đơn hàng.');
    } finally {
      setBusy(false);
    }
  };

  const handleVnpayNow = async () => {
    setBusy(true);
    try {
      const res = await paymentApi.createVnpay(order.id);
      if (res?.paymentUrl) {
        window.location.href = res.paymentUrl;
      }
    } catch (err) {
      toast.error(err.message || 'Không thể khởi tạo thanh toán VNPay.');
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <Spinner label="Đang tải chi tiết đơn hàng..." />;

  if (error || !order) {
    return (
      <div className="container page-section">
        <EmptyState
          icon={Package}
          title="Không tìm thấy đơn hàng"
          description={error}
          action={
            <Link to="/orders" className="btn btn--primary">
              Quay lại danh sách đơn hàng
            </Link>
          }
        />
      </div>
    );
  }

  const st = ORDER_STATUS[order.status] || { label: order.status, tone: 'neutral' };
  const paySt = PAYMENT_STATUS[order.paymentStatus] || {
    label: order.paymentStatus,
    tone: 'neutral',
  };
  const canCancel = order.status === 'PENDING';
  const canPayVnpay =
    order.paymentMethod === 'VNPAY' &&
    order.paymentStatus !== 'PAID' &&
    order.status !== 'CANCELLED';

  return (
    <div className="container page-section">
      <Link
        to="/orders"
        className="btn btn--ghost btn--sm"
        style={{ marginBottom: '1rem', paddingLeft: 0 }}
      >
        <ArrowLeft size={16} />
        Danh sách đơn hàng
      </Link>

      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '1rem',
          marginBottom: '1.5rem',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
            <h1 className="page-header__title">
              Đơn hàng #{order.code || String(order.id).slice(0, 8).toUpperCase()}
            </h1>
            <Badge tone={st.tone}>{st.label}</Badge>
            <Badge tone={paySt.tone}>{paySt.label}</Badge>
          </div>
          <p className="page-header__sub">
            Ngày đặt: {formatDate(order.createdAt)} · Cập nhật: {formatDate(order.updatedAt)}
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
          {canPayVnpay && (
            <button
              type="button"
              className="btn btn--blue"
              disabled={busy}
              onClick={handleVnpayNow}
            >
              <CreditCard size={16} />
              Thanh toán VNPay ngay
            </button>
          )}

          {canCancel && (
            <button
              type="button"
              className="btn btn--danger-outline"
              disabled={busy}
              onClick={handleCancelOrder}
            >
              <XCircle size={16} />
              Hủy đơn hàng
            </button>
          )}
        </div>
      </div>

      {/* Status Timeline */}
      <section className="checkout-block">
        <h2 className="checkout-block__title">Tiến trình đơn hàng</h2>
        <OrderTimeline
          status={order.status}
          cancelReason={order.cancelReason}
          history={order.history}
        />
      </section>

      <div className="two-col-layout">
        {/* Line Items Table */}
        <section className="checkout-block" style={{ marginBottom: 0 }}>
          <h2 className="checkout-block__title">
            Sản phẩm trong đơn ({(order.items || []).length})
          </h2>

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Sản phẩm</th>
                  <th>Phân loại / SKU</th>
                  <th className="text-right">Đơn giá</th>
                  <th className="text-right">SL</th>
                  <th className="text-right">Thành tiền</th>
                </tr>
              </thead>
              <tbody>
                {(order.items || []).map((it, idx) => (
                  <tr key={`${it.sku || it.productId}-${idx}`}>
                    <td>
                      <div className="product-cell">
                        <img
                          src={it.image || FALLBACK_IMAGE}
                          alt={it.productName || it.name}
                          className="table-thumb"
                          onError={(e) => {
                            e.currentTarget.src = FALLBACK_IMAGE;
                          }}
                        />
                        <Link
                          to={`/products/${it.productId}`}
                          style={{ fontWeight: 600 }}
                        >
                          {it.productName || it.name}
                        </Link>
                      </div>
                    </td>
                    <td>
                      <div>
                        {it.color} · Size {it.size}
                      </div>
                      {it.sku && <div className="mono text-muted">{it.sku}</div>}
                    </td>
                    <td className="text-right">{formatMoney(it.unitPrice ?? it.price)}</td>
                    <td className="text-right">{it.quantity}</td>
                    <td className="text-right" style={{ fontWeight: 600 }}>
                      {formatMoney(
                        it.lineTotal ?? Number(it.unitPrice ?? it.price) * Number(it.quantity),
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Shipping & Payment Summary */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          <section className="checkout-block" style={{ marginBottom: 0 }}>
            <h2 className="checkout-block__title">
              <MapPin size={17} />
              Thông tin giao nhận
            </h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', fontSize: '0.88rem' }}>
              {order.customerName && (
                <div>
                  <strong>Người nhận:</strong> {order.customerName}
                </div>
              )}
              {order.phone && (
                <div>
                  <strong>Điện thoại:</strong> {order.phone}
                </div>
              )}
              <div>
                <strong>Địa chỉ:</strong> {order.shippingAddress || '—'}
              </div>
              {order.note && (
                <div>
                  <strong>Ghi chú:</strong> {order.note}
                </div>
              )}
            </div>
          </section>

          <section className="checkout-block" style={{ marginBottom: 0 }}>
            <h2 className="checkout-block__title">
              <CreditCard size={17} />
              Thanh toán
            </h2>
            <div className="summary-row">
              <span>Phương thức</span>
              <strong>{PAYMENT_METHOD[order.paymentMethod] || order.paymentMethod}</strong>
            </div>
            <div className="summary-row">
              <span>Trạng thái</span>
              <Badge tone={paySt.tone}>{paySt.label}</Badge>
            </div>
            <div className="summary-row">
              <span>Tạm tính</span>
              <span>{formatMoney(order.subtotal ?? order.total)}</span>
            </div>
            <div className="summary-row">
              <span>Phí vận chuyển</span>
              <span>
                {Number(order.shippingFee || 0) === 0
                  ? 'Miễn phí'
                  : formatMoney(order.shippingFee)}
              </span>
            </div>
            <div className="summary-row summary-row--total">
              <span>Tổng thanh toán</span>
              <span>{formatMoney(order.total)}</span>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
