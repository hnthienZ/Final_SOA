import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  DollarSign,
  RefreshCw,
  ShoppingBag,
  TrendingUp,
} from 'lucide-react';
import { adminApi } from '../../api/services.js';
import { useToast } from '../../context/ToastContext.jsx';
import Badge from '../../components/ui/Badge.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import Spinner from '../../components/ui/Spinner.jsx';
import {
  FALLBACK_IMAGE,
  ORDER_STATUS,
  PAYMENT_METHOD,
  formatCompact,
  formatMoney,
  formatNumber,
} from '../../utils/format.js';

const PERIODS = [
  { days: 7, label: '7 ngày' },
  { days: 30, label: '30 ngày' },
  { days: 90, label: '90 ngày' },
];

const STATUS_BAR_COLOR = {
  PENDING: '#f59e0b',
  CONFIRMED: '#0284c7',
  SHIPPING: '#2563eb',
  COMPLETED: '#16a34a',
  CANCELLED: '#dc2626',
};

function RevenueChart({ series = [] }) {
  const [hoverIdx, setHoverIdx] = useState(null);

  if (!series.length) {
    return (
      <div className="text-muted" style={{ padding: '2rem 0', textAlign: 'center' }}>
        Chưa có dữ liệu doanh thu trong giai đoạn này.
      </div>
    );
  }

  const maxRev = Math.max(...series.map((d) => Number(d.revenue) || 0), 1);
  const width = 720;
  const height = 220;
  const padX = 16;
  const padY = 22;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;
  const barGap = series.length > 35 ? 2 : 6;
  const barW = Math.max(4, plotW / series.length - barGap);

  const activePoint = hoverIdx !== null ? series[hoverIdx] : series[series.length - 1];

  return (
    <div className="svg-chart-wrap">
      {activePoint && (
        <div className="chart-tooltip">
          <span>
            Ngày: <strong>{activePoint.date}</strong>
          </span>
          <span>
            Doanh thu: <strong>{formatMoney(activePoint.revenue)}</strong>
          </span>
          <span>
            Số đơn: <strong>{formatNumber(activePoint.orders)} đơn</strong>
          </span>
        </div>
      )}

      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{ width: '100%', height: 'auto', overflow: 'visible' }}
        role="img"
        aria-label="Biểu đồ doanh thu và đơn hàng theo ngày"
      >
        {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
          const y = padY + plotH * (1 - ratio);
          return (
            <line
              key={ratio}
              x1={padX}
              x2={width - padX}
              y1={y}
              y2={y}
              stroke="#e2e8f0"
              strokeDasharray="3 3"
            />
          );
        })}

        {series.map((d, i) => {
          const rev = Number(d.revenue) || 0;
          const h = Math.max(rev > 0 ? 4 : 1, (rev / maxRev) * plotH);
          const x = padX + i * (plotW / series.length) + barGap / 2;
          const y = padY + plotH - h;
          const isHovered = hoverIdx === i;

          return (
            <g
              key={d.date || i}
              onMouseEnter={() => setHoverIdx(i)}
              onMouseLeave={() => setHoverIdx(null)}
              style={{ cursor: 'pointer' }}
            >
              <rect
                x={x}
                y={padY}
                width={barW}
                height={plotH}
                fill="transparent"
              />
              <rect
                x={x}
                y={y}
                width={barW}
                height={h}
                rx={Math.min(4, barW / 2)}
                fill={isHovered ? '#1d4ed8' : '#3b82f6'}
                opacity={hoverIdx === null || isHovered ? 0.92 : 0.45}
              />
            </g>
          );
        })}
      </svg>

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          fontSize: '0.75rem',
          color: '#64748b',
          marginTop: 4,
        }}
      >
        <span>{series[0]?.date}</span>
        <span>Đỉnh ngày: {formatCompact(maxRev)}₫</span>
        <span>{series[series.length - 1]?.date}</span>
      </div>
    </div>
  );
}

export default function AdminDashboardPage() {
  const toast = useToast();
  const [days, setDays] = useState(30);
  const [report, setReport] = useState(null);
  const [invSummary, setInvSummary] = useState(null);
  const [lowStock, setLowStock] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [rep, invSum, lowList] = await Promise.all([
        adminApi.report(days),
        adminApi.inventorySummary().catch(() => null),
        adminApi.inventory({ status: 'low' }).catch(() => []),
      ]);
      setReport(rep);
      setInvSummary(invSum);
      setLowStock(Array.isArray(lowList) ? lowList : []);
    } catch (err) {
      toast.error(err.message || 'Không thể tải dữ liệu báo cáo.');
    } finally {
      setLoading(false);
    }
  }, [days, toast]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading && !report) return <Spinner label="Đang tổng hợp báo cáo kinh doanh..." />;

  const totals = report?.totals || {};
  const statusBreakdown = report?.statusBreakdown || [];
  const paymentMethods = report?.paymentMethods || [];
  const topProducts = report?.topProducts || [];
  const totalStatusCount =
    statusBreakdown.reduce((sum, s) => sum + Number(s.count || 0), 0) || 1;
  const totalMethodRev =
    paymentMethods.reduce((sum, m) => sum + Number(m.revenue || 0), 0) || 1;

  const alertSkuCount =
    (Number(invSummary?.lowCount) || 0) + (Number(invSummary?.outCount) || 0);

  return (
    <div>
      <div className="admin-page-head">
        <div>
          <h2 className="admin-page-head__title">Tổng quan &amp; Báo cáo doanh thu</h2>
          <p className="admin-page-head__sub">
            Số liệu kinh doanh, cơ cấu thanh toán và cảnh báo tồn kho thời gian thực.
          </p>
        </div>

        <div className="admin-page-head__actions">
          <div className="tabs" style={{ background: '#fff', padding: 3, borderRadius: 999, border: '1px solid var(--admin-border)' }}>
            {PERIODS.map((p) => (
              <button
                key={p.days}
                type="button"
                className={`tab-btn ${days === p.days ? 'tab-btn--active' : ''}`}
                style={{ padding: '0.35rem 0.85rem', fontSize: '0.8rem' }}
                onClick={() => setDays(p.days)}
              >
                {p.label}
              </button>
            ))}
          </div>
          <button type="button" className="btn btn--outline btn--sm" onClick={load}>
            <RefreshCw size={14} />
            Làm mới
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div>
            <div className="kpi-card__label">Tổng doanh thu ({days}N)</div>
            <div className="kpi-card__value">{formatMoney(totals.revenue)}</div>
            <div className="kpi-card__sub">
              Hoàn tất: {formatNumber(totals.completed)} đơn
            </div>
          </div>
          <div className="kpi-card__icon kpi-card__icon--green">
            <DollarSign size={20} />
          </div>
        </div>

        <div className="kpi-card">
          <div>
            <div className="kpi-card__label">Tổng đơn hàng</div>
            <div className="kpi-card__value">{formatNumber(totals.orders)}</div>
            <div className="kpi-card__sub">
              Đang giao: {formatNumber(totals.shipping)} · Đã duyệt: {formatNumber(totals.confirmed)}
            </div>
          </div>
          <div className="kpi-card__icon kpi-card__icon--blue">
            <ShoppingBag size={20} />
          </div>
        </div>

        <div className="kpi-card">
          <div>
            <div className="kpi-card__label">Giá trị đơn TB (AOV)</div>
            <div className="kpi-card__value">{formatMoney(totals.avgOrderValue)}</div>
            <div className="kpi-card__sub">Trung bình trên mỗi đơn hợp lệ</div>
          </div>
          <div className="kpi-card__icon kpi-card__icon--purple">
            <TrendingUp size={20} />
          </div>
        </div>

        <div className="kpi-card">
          <div>
            <div className="kpi-card__label">Đơn chờ duyệt</div>
            <div className="kpi-card__value">{formatNumber(totals.pending)}</div>
            <div className="kpi-card__sub">
              <Link to="/admin/orders?status=PENDING" style={{ color: '#2563eb', fontWeight: 600 }}>
                Xử lý ngay →
              </Link>
            </div>
          </div>
          <div className="kpi-card__icon kpi-card__icon--amber">
            <Clock size={20} />
          </div>
        </div>

        <div className="kpi-card">
          <div>
            <div className="kpi-card__label">Cảnh báo SKU kho</div>
            <div className="kpi-card__value">{formatNumber(alertSkuCount)}</div>
            <div className="kpi-card__sub">
              Sắp hết: {formatNumber(invSummary?.lowCount)} · Hết hàng:{' '}
              {formatNumber(invSummary?.outCount)}
            </div>
          </div>
          <div className="kpi-card__icon kpi-card__icon--red">
            <AlertTriangle size={20} />
          </div>
        </div>
      </div>

      {/* Main Chart + Status Breakdown */}
      <div className="dashboard-grid">
        <section className="admin-card">
          <div className="admin-card__head">
            <h3 className="admin-card__title">Biểu đồ doanh thu &amp; đơn hàng theo ngày</h3>
            <span className="text-muted" style={{ fontSize: '0.8rem' }}>
              Di chuột vào cột để xem chi tiết
            </span>
          </div>
          <RevenueChart series={report?.revenueByDay || []} />
        </section>

        <section className="admin-card">
          <div className="admin-card__head">
            <h3 className="admin-card__title">Tỷ trọng trạng thái đơn hàng</h3>
          </div>
          {statusBreakdown.length === 0 ? (
            <p className="text-muted">Chưa có dữ liệu đơn hàng.</p>
          ) : (
            <div className="breakdown-list">
              {statusBreakdown.map((row) => {
                const st = ORDER_STATUS[row.status] || { label: row.status, tone: 'neutral' };
                const pct = Math.round((Number(row.count || 0) / totalStatusCount) * 100);
                return (
                  <div key={row.status}>
                    <div className="breakdown-row__top">
                      <Badge tone={st.tone}>{st.label}</Badge>
                      <span>
                        <strong>{formatNumber(row.count)}</strong> đơn ({pct}%)
                      </span>
                    </div>
                    <div className="breakdown-bar">
                      <div
                        className="breakdown-bar__fill"
                        style={{
                          width: `${pct}%`,
                          background: STATUS_BAR_COLOR[row.status] || '#64748b',
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div
            style={{
              marginTop: '1.5rem',
              paddingTop: '1.15rem',
              borderTop: '1px solid var(--admin-border)',
            }}
          >
            <h4 style={{ fontSize: '0.88rem', fontWeight: 600, marginBottom: '0.75rem' }}>
              So sánh kênh thanh toán (COD vs VNPay)
            </h4>
            {paymentMethods.length === 0 ? (
              <p className="text-muted" style={{ fontSize: '0.84rem' }}>
                Chưa có giao dịch phát sinh.
              </p>
            ) : (
              <div className="breakdown-list">
                {paymentMethods.map((pm) => {
                  const pct = Math.round((Number(pm.revenue || 0) / totalMethodRev) * 100);
                  return (
                    <div key={pm.method}>
                      <div className="breakdown-row__top">
                        <span style={{ fontWeight: 600 }}>
                          {PAYMENT_METHOD[pm.method] || pm.method}
                        </span>
                        <span>
                          {formatMoney(pm.revenue)} ({formatNumber(pm.count)} đơn)
                        </span>
                      </div>
                      <div className="breakdown-bar">
                        <div
                          className="breakdown-bar__fill"
                          style={{
                            width: `${pct}%`,
                            background: pm.method === 'VNPAY' ? '#2563eb' : '#0f172a',
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Top Selling Products + Low Stock Alert Widget */}
      <div className="dashboard-grid dashboard-grid--equal">
        <section className="admin-card">
          <div className="admin-card__head">
            <h3 className="admin-card__title">Top sản phẩm bán chạy</h3>
            <Link to="/admin/products" className="btn btn--ghost btn--sm">
              Quản lý SP <ArrowRight size={14} />
            </Link>
          </div>

          {topProducts.length === 0 ? (
            <EmptyState
              title="Chưa có dữ liệu bán chạy"
              description="Các sản phẩm có doanh số cao nhất sẽ xuất hiện tại đây."
            />
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Sản phẩm</th>
                    <th className="text-right">SL bán</th>
                    <th className="text-right">Doanh thu</th>
                  </tr>
                </thead>
                <tbody>
                  {topProducts.map((tp, idx) => (
                    <tr key={tp.productId || idx}>
                      <td>
                        <div className="product-cell">
                          <img
                            src={tp.image || FALLBACK_IMAGE}
                            alt={tp.productName}
                            className="table-thumb"
                            onError={(e) => {
                              e.currentTarget.src = FALLBACK_IMAGE;
                            }}
                          />
                          <span style={{ fontWeight: 600 }}>{tp.productName}</span>
                        </div>
                      </td>
                      <td className="text-right">{formatNumber(tp.quantity)}</td>
                      <td className="text-right" style={{ fontWeight: 600 }}>
                        {formatMoney(tp.revenue)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="admin-card">
          <div className="admin-card__head">
            <h3 className="admin-card__title">Cảnh báo SKU sắp hết / hết hàng</h3>
            <Link to="/admin/inventory?status=low" className="btn btn--ghost btn--sm">
              Nhập kho ngay <ArrowRight size={14} />
            </Link>
          </div>

          {lowStock.length === 0 ? (
            <EmptyState
              title="Tồn kho ổn định"
              description="Tất cả các phiên bản SKU hiện đều cao hơn ngưỡng cảnh báo tối thiểu."
            />
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>SKU</th>
                    <th>Phân loại</th>
                    <th className="text-right">Khả dụng</th>
                    <th className="text-right">Ngưỡng</th>
                  </tr>
                </thead>
                <tbody>
                  {lowStock.slice(0, 8).map((row) => (
                    <tr key={row.sku || `${row.productId}-${row.size}-${row.color}`}>
                      <td className="mono">{row.sku || String(row.productId).slice(-6)}</td>
                      <td>
                        {row.color} · Size {row.size}
                      </td>
                      <td className="text-right">
                        <Badge tone={Number(row.available) <= 0 ? 'danger' : 'warning'}>
                          {row.available}
                        </Badge>
                      </td>
                      <td className="text-right text-muted">{row.threshold ?? 5}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
