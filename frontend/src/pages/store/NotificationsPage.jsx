import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Bell, Mail, RefreshCw } from 'lucide-react';
import { paymentApi } from '../../api/services.js';
import { useToast } from '../../context/ToastContext.jsx';
import Badge from '../../components/ui/Badge.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import Spinner from '../../components/ui/Spinner.jsx';
import { NOTIFICATION_EVENT_LABEL, formatDate } from '../../utils/format.js';

export default function NotificationsPage() {
  const toast = useToast();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await paymentApi.notifications();
      setItems(Array.isArray(data) ? data : []);
    } catch (err) {
      toast.error(err.message || 'Không thể tải thông báo.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <Spinner label="Đang tải thông báo..." />;

  return (
    <div className="container page-section" style={{ maxWidth: 920 }}>
      <div
        className="page-header"
        style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: '1rem' }}
      >
        <div>
          <h1 className="page-header__title">Thông báo đơn hàng &amp; Thanh toán</h1>
          <p className="page-header__sub">
            Các email xác nhận tự động được gửi qua hệ thống Event-Driven (RabbitMQ).
          </p>
        </div>

        <button type="button" className="btn btn--outline btn--sm" onClick={load}>
          <RefreshCw size={14} />
          Làm mới
        </button>
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon={Bell}
          title="Chưa có thông báo nào"
          description="Khi bạn đặt hàng hoặc thanh toán, các thông báo và hóa đơn điện tử sẽ hiển thị tại đây."
          action={
            <Link to="/shop" className="btn btn--primary">
              Bắt đầu mua sắm
            </Link>
          }
        />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          {items.map((notif) => {
            const rawType = notif.type || notif.event || 'NOTIFICATION';
            const meta = NOTIFICATION_EVENT_LABEL[rawType] || {
              label: rawType,
              tone: 'neutral',
            };
            const statusTone = notif.status === 'FAILED' ? 'danger' : 'success';

            return (
              <article
                key={notif.id}
                className="order-card"
                style={{ marginBottom: 0, display: 'flex', gap: '1rem', alignItems: 'flex-start' }}
              >
                <div
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: '50%',
                    background: 'var(--bg-subtle)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <Mail size={18} />
                </div>

                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.5rem',
                      flexWrap: 'wrap',
                      marginBottom: '0.35rem',
                    }}
                  >
                    <Badge tone={meta.tone}>{meta.label}</Badge>
                    <Badge tone={statusTone}>
                      {notif.channel || 'EMAIL'} · {notif.status === 'FAILED' ? 'Lỗi gửi' : 'Đã gửi'}
                    </Badge>
                    <span className="text-muted" style={{ fontSize: '0.78rem', marginLeft: 'auto' }}>
                      {formatDate(notif.createdAt)}
                    </span>
                  </div>

                  <div style={{ fontWeight: 600, fontSize: '0.94rem', marginBottom: '0.25rem' }}>
                    {notif.subject || `Thông báo sự kiện ${meta.label}`}
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: '0.5rem',
                      fontSize: '0.82rem',
                      color: 'var(--text-muted)',
                    }}
                  >
                    <span>Người nhận: {notif.userEmail}</span>
                    {notif.orderId && (
                      <Link
                        to={`/orders/${notif.orderId}`}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          color: 'var(--text-primary)',
                          fontWeight: 600,
                        }}
                      >
                        Đơn #{notif.orderCode || String(notif.orderId).slice(0, 8).toUpperCase()}
                        <ArrowRight size={13} />
                      </Link>
                    )}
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
