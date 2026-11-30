import { useCallback, useEffect, useMemo, useState } from 'react';
import { Mail, RefreshCw, Search, Send } from 'lucide-react';
import { adminApi } from '../../api/services.js';
import { useToast } from '../../context/ToastContext.jsx';
import Badge from '../../components/ui/Badge.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import Spinner from '../../components/ui/Spinner.jsx';
import { NOTIFICATION_EVENT_LABEL, formatDate, formatNumber } from '../../utils/format.js';

export default function AdminNotificationsPage() {
  const toast = useToast();

  const [logs, setLogs] = useState([]);
  const [config, setConfig] = useState(null);
  const [testEmail, setTestEmail] = useState('');
  const [sendingTest, setSendingTest] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [list, cfg] = await Promise.all([
        adminApi.notifications(),
        adminApi.notificationConfig().catch(() => null),
      ]);
      setLogs(Array.isArray(list) ? list : []);
      if (cfg) setConfig(cfg);
    } catch (err) {
      toast.error(err.message || 'Không thể tải nhật ký email.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSendTest = async (event) => {
    event.preventDefault();
    const to = testEmail.trim();
    if (!to) {
      toast.error('Vui lòng nhập email người nhận để gửi thử.');
      return;
    }
    setSendingTest(true);
    try {
      await adminApi.sendTestEmail(to);
      toast.success(
        config?.smtp?.mode === 'mailpit_local'
          ? `Đã gửi email kiểm tra tới ${to}! Mở Mailpit (http://localhost:8025) để xem.`
          : `Đã gửi email thật qua ${config?.smtp?.host} tới ${to}! Hãy kiểm tra hộp thư đến.`,
      );
      setTestEmail('');
      load();
    } catch (err) {
      toast.error(err.message || 'Gửi email kiểm tra thất bại.');
      load();
    } finally {
      setSendingTest(false);
    }
  };

  const filtered = useMemo(() => {
    return logs.filter((item) => {
      if (statusFilter && item.status !== statusFilter) return false;
      if (!search.trim()) return true;
      const q = search.trim().toLowerCase();
      return (
        String(item.userEmail || '').toLowerCase().includes(q) ||
        String(item.subject || '').toLowerCase().includes(q) ||
        String(item.orderCode || '').toLowerCase().includes(q) ||
        String(item.type || item.event || '').toLowerCase().includes(q)
      );
    });
  }, [logs, search, statusFilter]);

  return (
    <div>
      <div className="admin-page-head">
        <div>
          <h2 className="admin-page-head__title">Nhật ký Email &amp; Sự kiện (Event Bus)</h2>
          <p className="admin-page-head__sub">
            Theo dõi toàn bộ email hóa đơn gửi tự động qua RabbitMQ &amp; kiểm tra trực tiếp kết nối SMTP / VNPay / VietQR.
          </p>
        </div>

        <button type="button" className="btn btn--outline btn--sm" onClick={load}>
          <RefreshCw size={14} />
          Làm mới
        </button>
      </div>

      {config && (
        <div
          style={{
            background: '#fff',
            border: '1px solid #e2e8f0',
            borderRadius: 12,
            padding: '1rem 1.25rem',
            marginBottom: '1.25rem',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '1rem',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center', fontSize: '0.83rem' }}>
            <div>
              <span className="text-muted">Máy chủ SMTP: </span>
              <strong>
                {config.smtp?.host}:{config.smtp?.port}
              </strong>{' '}
              <Badge tone={config.smtp?.mode === 'external_smtp' ? 'success' : 'info'}>
                {config.smtp?.mode === 'external_smtp' ? 'Gmail / External SMTP' : 'Mailpit (:8025)'}
              </Badge>
            </div>
            <div>
              <span className="text-muted">Cổng VNPay: </span>
              <Badge tone={config.vnpay?.mode === 'vnpay_sandbox_external' ? 'success' : 'primary'}>
                {config.vnpay?.tmnCode}
              </Badge>
            </div>
            <div>
              <span className="text-muted">Mã VietQR: </span>
              <Badge tone={config.vietqr?.configured ? 'success' : 'neutral'}>
                {config.vietqr?.configured ? config.vietqr.accountName : 'QR Demo NCB'}
              </Badge>
            </div>
          </div>

          <form onSubmit={handleSendTest} style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <input
              type="email"
              className="input"
              style={{ width: 250, height: 36 }}
              placeholder="Nhập Gmail để gửi mail test..."
              value={testEmail}
              onChange={(e) => setTestEmail(e.target.value)}
            />
            <button type="submit" className="btn btn--primary btn--sm" disabled={sendingTest}>
              <Send size={14} />
              {sendingTest ? 'Đang gửi...' : 'Gửi Email Test'}
            </button>
          </form>
        </div>
      )}

      <div className="admin-filter-bar">
        <div style={{ display: 'flex', gap: '0.65rem', alignItems: 'center' }}>
          <select
            className="select"
            style={{ width: 180 }}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="">Tất cả trạng thái</option>
            <option value="SENT">Đã gửi (SENT)</option>
            <option value="FAILED">Thất bại (FAILED)</option>
          </select>
          <span className="text-muted" style={{ fontSize: '0.84rem' }}>
            Hiển thị <strong>{formatNumber(filtered.length)}</strong> bản ghi
          </span>
        </div>

        <div className="search-box">
          <Search size={16} />
          <input
            type="search"
            className="input"
            placeholder="Tìm email nhận, tiêu đề, mã đơn, loại sự kiện..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {loading ? (
        <Spinner label="Đang tải nhật ký thông báo..." />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Mail}
          title="Chưa có nhật ký email nào"
          description="Khi phát sinh đơn hàng hoặc sự kiện thanh toán, bản ghi gửi email sẽ xuất hiện tại đây."
        />
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Sự kiện</th>
                <th>Người nhận</th>
                <th>Tiêu đề Email</th>
                <th>Mã đơn</th>
                <th>Kênh</th>
                <th>Trạng thái</th>
                <th>Thời gian</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((item) => {
                const rawType = item.type || item.event || 'EVENT';
                const meta = NOTIFICATION_EVENT_LABEL[rawType] || {
                  label: rawType,
                  tone: 'neutral',
                };
                const failed = item.status === 'FAILED';

                return (
                  <tr key={item.id}>
                    <td>
                      <Badge tone={meta.tone}>{meta.label}</Badge>
                      <div className="mono text-muted" style={{ fontSize: '0.7rem', marginTop: 2 }}>
                        {rawType}
                      </div>
                    </td>
                    <td>{item.userEmail || '—'}</td>
                    <td style={{ maxWidth: 320 }}>
                      <div style={{ fontWeight: 500 }}>{item.subject || meta.label}</div>
                      {item.error && (
                        <div style={{ color: '#dc2626', fontSize: '0.75rem', marginTop: 2 }}>
                          Lỗi: {item.error}
                        </div>
                      )}
                    </td>
                    <td className="mono">
                      {item.orderCode ||
                        (item.orderId ? String(item.orderId).slice(0, 8).toUpperCase() : '—')}
                    </td>
                    <td>
                      <Badge tone="neutral">{item.channel || 'EMAIL'}</Badge>
                    </td>
                    <td>
                      <Badge tone={failed ? 'danger' : 'success'}>
                        {failed ? 'FAILED' : item.status || 'SENT'}
                      </Badge>
                    </td>
                    <td style={{ fontSize: '0.8rem', color: '#64748b' }}>
                      {formatDate(item.createdAt)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
