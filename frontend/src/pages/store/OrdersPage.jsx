import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CreditCard, Package } from 'lucide-react';
import { orderApi, paymentApi } from '../../api/services.js';
import { useToast } from '../../context/ToastContext.jsx';
import Badge from '../../components/ui/Badge.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import Spinner from '../../components/ui/Spinner.jsx';
import {
  FALLBACK_IMAGE,
  ORDER_STATUS,
  PAYMENT_METHOD,
  PAYMENT_STATUS,
  formatDate,
  formatMoney,
} from '../../utils/format.js';

const STATUS_TABS = [
  { key: 'ALL', label: 'Tất cả' },
  { key: 'PENDING', label: 'Chờ xác nhận' },
  { key: 'CONFIRMED', label: 'Đã xác nhận' },
  { key: 'SHIPPING', label: 'Đang giao' },
  { key: 'COMPLETED', label: 'Hoàn tất' },
  { key: 'CANCELLED', label: 'Đã hủy' },
];

export default function OrdersPage() {
  const toast = useToast();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('ALL');
  const [payingId, setPayingId] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await orderApi.list();
      setOrders(Array.isArray(data) ? data : data?.items || []);
    } catch (err) {
      toast.error(err.message || 'Không thể tải danh sách đơn hàng.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const counts = useMemo(() => {
    const map = { ALL: orders.length };
    orders.forEach((o) => {
      map[o.status] = (map[o.status] || 0) + 1;
    });
    return map;
  }, [orders]);

  const filtered = useMemo(
    () => (activeTab === 'ALL' ? orders : orders.filter((o) => o.status === activeTab)),
    [orders, activeTab],
  );

  const handlePayNow = async (orderId) => {
    setPayingId(orderId);
    try {
      const res = await paymentApi.createVnpay(orderId);
      if (res?.paymentUrl) window.location.href = res.paymentUrl;
    } catch (err) {
      toast.error(err.message || 'Không thể tạo liên kết VNPay.');
    } finally {
      setPayingId('');
    }
  };

  if (loading) return <Spinner label="Đang tải đơn hàng của bạn..." />;

  return (
    <div className="container page-section">
      <div className="page-header">
        <h1 className="page-header__title">Đơn hàng của tôi</h1>
        <p className="page-header__sub">
          Theo dõi trạng thái xử lý, vận chuyển và lịch sử mua sắm tại ATELIER.
        </p>
      </div>

      <div className="tabs" style={{ marginBottom: '1.5rem' }} role="tablist">
        {STATUS_TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.key}
            className={`tab-btn ${activeTab === tab.key ? 'tab-btn--active' : ''}`}
            onClick={() => setActiveTab(tab.key)}
          >
            <span>{tab.label}</span>
            <span style={{ opacity: 0.75, fontSize: '0.76rem' }}>({counts[tab.key] || 0})</span>
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={Package}
          title="Chưa có đơn hàng nào"
          description={
            activeTab === 'ALL'
              ? 'Bạn chưa thực hiện đơn hàng nào tại ATELIER.'
              : 'Không có đơn hàng nào ở trạng thái đã chọn.'
          }
          action={
            <Link to="/shop" className="btn btn--primary btn--editorial">
              Khám phá cửa hàng
            </Link>
          }
        />
      ) : (
        <div>
          {filtered.map((order) => {
            const st = ORDER_STATUS[order.status] || { label: order.status, tone: 'neutral' };
            const paySt = PAYMENT_STATUS[order.paymentStatus] || {
              label: order.paymentStatus,
              tone: 'neutral',
            };
            const canPayVnpay =
              order.paymentMethod === 'VNPAY' &&
              order.paymentStatus !== 'PAID' &&
              order.status !== 'CANCELLED';

            return (
              <article key={order.id} className="order-card">
                <div className="order-card__head">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                    <Link
                      to={`/orders/${order.id}`}
                      className="mono"
                      style={{ fontWeight: 700, fontSize: '0.92rem' }}
                    >
                      #{order.code || String(order.id).slice(0, 8).toUpperCase()}
                    </Link>
                    <span className="text-muted" style={{ fontSize: '0.8rem' }}>
                      Đặt lúc {formatDate(order.createdAt)}
                    </span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <Badge tone={st.tone}>{st.label}</Badge>
                    <Badge tone={paySt.tone}>{paySt.label}</Badge>
                  </div>
                </div>

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '1rem',
                  }}
                >
                  <div className="order-card__thumbs">
                    {(order.items || []).slice(0, 4).map((it, idx) => (
                      <img
                        key={`${it.sku || it.productId}-${idx}`}
                        src={it.image || FALLBACK_IMAGE}
                        alt={it.productName || it.name}
                        className="order-card__thumb"
                        title={`${it.productName || it.name} (${it.color} · ${it.size}) × ${it.quantity}`}
                        onError={(e) => {
                          e.currentTarget.src = FALLBACK_IMAGE;
                        }}
                      />
                    ))}
                    <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                      <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                        {(order.items || []).length} dòng sản phẩm
                      </div>
                      <div>{PAYMENT_METHOD[order.paymentMethod] || order.paymentMethod}</div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', marginLeft: 'auto' }}>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>Tổng tiền</div>
                      <div style={{ fontSize: '1.08rem', fontWeight: 700 }}>
                        {formatMoney(order.total)}
                      </div>
                    </div>

                    {canPayVnpay && (
                      <button
                        type="button"
                        className="btn btn--blue btn--sm"
                        disabled={payingId === order.id}
                        onClick={() => handlePayNow(order.id)}
                      >
                        <CreditCard size={14} />
                        {payingId === order.id ? 'Đang mở...' : 'Thanh toán VNPay'}
                      </button>
                    )}

                    <Link to={`/orders/${order.id}`} className="btn btn--outline btn--sm">
                      Chi tiết
                      <ArrowRight size={14} />
                    </Link>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
