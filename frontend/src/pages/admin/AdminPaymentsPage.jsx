import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, CreditCard, RefreshCw, RotateCcw, Search, Wallet } from 'lucide-react';
import { adminApi } from '../../api/services.js';
import Badge from '../../components/ui/Badge.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import Spinner from '../../components/ui/Spinner.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import {
  PAYMENT_STATUS,
  formatDate,
  formatMoney,
  formatNumber,
} from '../../utils/format.js';

export default function AdminPaymentsPage() {
  const toast = useToast();

  const [summary, setSummary] = useState(null);
  const [payments, setPayments] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [methodFilter, setMethodFilter] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [sum, list] = await Promise.all([
        adminApi.paymentSummary().catch(() => null),
        adminApi.payments({ status: statusFilter, method: methodFilter }),
      ]);
      setSummary(sum);
      setPayments(Array.isArray(list) ? list : []);
    } catch (err) {
      toast.error(err.message || 'Không thể tải dữ liệu đối soát thanh toán.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, methodFilter, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    if (!search.trim()) return payments;
    const q = search.trim().toLowerCase();
    return payments.filter(
      (p) =>
        String(p.txnRef || '').toLowerCase().includes(q) ||
        String(p.orderCode || '').toLowerCase().includes(q) ||
        String(p.userEmail || '').toLowerCase().includes(q) ||
        String(p.transactionNo || '').toLowerCase().includes(q),
    );
  }, [payments, search]);

  const vnpayStat = (summary?.byMethod || []).find((m) => m.method === 'VNPAY');
  const codStat = (summary?.byMethod || []).find((m) => m.method === 'COD');

  return (
    <div>
      <div className="admin-page-head">
        <div>
          <h2 className="admin-page-head__title">Đối soát thanh toán</h2>
          <p className="admin-page-head__sub">
            Theo dõi dòng tiền thực thu, hoàn tiền và đối chiếu mã giao dịch VNPay / COD.
          </p>
        </div>

        <button type="button" className="btn btn--outline btn--sm" onClick={load}>
          <RefreshCw size={14} />
          Làm mới
        </button>
      </div>

      {/* Summary Cards */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div>
            <div className="kpi-card__label">Tổng thực thu (PAID)</div>
            <div className="kpi-card__value">{formatMoney(summary?.paidAmount)}</div>
          </div>
          <div className="kpi-card__icon kpi-card__icon--green">
            <CheckCircle2 size={20} />
          </div>
        </div>

        <div className="kpi-card">
          <div>
            <div className="kpi-card__label">Tổng hoàn tiền (REFUNDED)</div>
            <div className="kpi-card__value">{formatMoney(summary?.refundedAmount)}</div>
          </div>
          <div className="kpi-card__icon kpi-card__icon--amber">
            <RotateCcw size={20} />
          </div>
        </div>

        <div className="kpi-card">
          <div>
            <div className="kpi-card__label">Giao dịch VNPay</div>
            <div className="kpi-card__value">{formatMoney(vnpayStat?.amount)}</div>
            <div className="kpi-card__sub">{formatNumber(vnpayStat?.count)} giao dịch</div>
          </div>
          <div className="kpi-card__icon kpi-card__icon--blue">
            <CreditCard size={20} />
          </div>
        </div>

        <div className="kpi-card">
          <div>
            <div className="kpi-card__label">Thu hộ COD</div>
            <div className="kpi-card__value">{formatMoney(codStat?.amount)}</div>
            <div className="kpi-card__sub">{formatNumber(codStat?.count)} giao dịch</div>
          </div>
          <div className="kpi-card__icon kpi-card__icon--purple">
            <Wallet size={20} />
          </div>
        </div>
      </div>

      <div className="admin-filter-bar">
        <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap' }}>
          <select
            className="select"
            style={{ width: 180 }}
            value={methodFilter}
            onChange={(e) => setMethodFilter(e.target.value)}
          >
            <option value="">Tất cả phương thức</option>
            <option value="VNPAY">VNPay</option>
            <option value="COD">COD</option>
          </select>

          <select
            className="select"
            style={{ width: 190 }}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="">Tất cả trạng thái</option>
            <option value="PAID">Đã thanh toán (PAID)</option>
            <option value="UNPAID">Chưa thanh toán (UNPAID)</option>
            <option value="PENDING">Đang xử lý (PENDING)</option>
            <option value="FAILED">Thất bại (FAILED)</option>
            <option value="REFUNDED">Đã hoàn tiền (REFUNDED)</option>
          </select>
        </div>

        <div className="search-box">
          <Search size={16} />
          <input
            type="search"
            className="input"
            placeholder="Tìm TxnRef, mã đơn, email, mã GD..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {loading ? (
        <Spinner label="Đang tải bảng đối soát thanh toán..." />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={CreditCard}
          title="Không có giao dịch nào"
          description="Chưa có bản ghi thanh toán nào khớp với bộ lọc hiện tại."
        />
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>TxnRef</th>
                <th>Mã đơn</th>
                <th>Khách hàng</th>
                <th>Kênh</th>
                <th className="text-right">Số tiền</th>
                <th>Ngân hàng / Mã GD</th>
                <th>Trạng thái</th>
                <th>Thời gian thu</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => {
                const st = PAYMENT_STATUS[p.status] || { label: p.status, tone: 'neutral' };
                return (
                  <tr key={p.id || p.transactionId}>
                    <td className="mono">{p.txnRef || String(p.id || p.transactionId).slice(0, 10)}</td>
                    <td className="mono" style={{ fontWeight: 600 }}>
                      {p.orderCode || String(p.orderId).slice(0, 8).toUpperCase()}
                    </td>
                    <td>{p.userEmail || '—'}</td>
                    <td>
                      <Badge tone={p.method === 'VNPAY' ? 'primary' : 'neutral'}>{p.method}</Badge>
                    </td>
                    <td className="text-right" style={{ fontWeight: 700 }}>
                      {formatMoney(p.amount)}
                    </td>
                    <td className="mono" style={{ fontSize: '0.78rem' }}>
                      {p.bankCode ? <div>{p.bankCode}</div> : null}
                      {p.transactionNo ? (
                        <div className="text-muted">#{p.transactionNo}</div>
                      ) : (
                        !p.bankCode && '—'
                      )}
                    </td>
                    <td>
                      <Badge tone={st.tone}>{st.label}</Badge>
                    </td>
                    <td style={{ fontSize: '0.8rem', color: '#64748b' }}>
                      {formatDate(p.paidAt || p.createdAt)}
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
