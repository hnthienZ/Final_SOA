import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpFromLine,
  Boxes,
  History,
  Layers,
  Lock,
  RefreshCw,
  Search,
  Settings2,
} from 'lucide-react';
import { adminApi } from '../../api/services.js';
import Badge from '../../components/ui/Badge.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import Modal from '../../components/ui/Modal.jsx';
import Spinner from '../../components/ui/Spinner.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import {
  MOVEMENT_REASON,
  formatDate,
  formatNumber,
  resolveColorHex,
} from '../../utils/format.js';
import WarehouseVoucherModal from './WarehouseVoucherModal.jsx';

export default function AdminInventoryPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const toast = useToast();

  const statusTab = searchParams.get('status') || 'all'; // 'all' | 'low' | 'out' | 'movements'
  const [search, setSearch] = useState('');

  const [summary, setSummary] = useState(null);
  const [rows, setRows] = useState([]);
  const [allRows, setAllRows] = useState([]);
  const [movements, setMovements] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);

  const [voucherModal, setVoucherModal] = useState({ open: false, mode: 'receipt', row: null });
  const [thresholdRow, setThresholdRow] = useState(null);
  const [thresholdVal, setThresholdVal] = useState('5');
  const [savingThreshold, setSavingThreshold] = useState(false);

  const productMap = useMemo(() => {
    const map = new Map();
    products.forEach((p) => {
      map.set(String(p._id || p.id), p);
    });
    return map;
  }, [products]);

  const stockMap = useMemo(() => {
    const map = new Map();
    allRows.forEach((r) => {
      map.set(`${r.productId}|${r.size}|${r.color}`, r);
    });
    return map;
  }, [allRows]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [sumData, prodList, fullStock] = await Promise.all([
        adminApi.inventorySummary().catch(() => null),
        adminApi.products({}).catch(() => []),
        adminApi.inventory({ status: 'all' }).catch(() => []),
      ]);
      setSummary(sumData);
      setProducts(Array.isArray(prodList) ? prodList : prodList?.items || []);
      setAllRows(Array.isArray(fullStock) ? fullStock : []);

      if (statusTab === 'movements') {
        const movs = await adminApi.movements({ limit: 200 });
        setMovements(Array.isArray(movs) ? movs : []);
      } else {
        const filteredStock = await adminApi.inventory({
          status: statusTab,
          search: search.trim(),
        });
        setRows(Array.isArray(filteredStock) ? filteredStock : []);
      }
    } catch (err) {
      toast.error(err.message || 'Không thể tải dữ liệu tồn kho.');
    } finally {
      setLoading(false);
    }
  }, [statusTab, search, toast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const switchTab = (nextStatus) => {
    const next = new URLSearchParams(searchParams);
    if (nextStatus === 'all') next.delete('status');
    else next.set('status', nextStatus);
    setSearchParams(next);
  };

  const openThresholdModal = (row) => {
    setThresholdRow(row);
    setThresholdVal(String(row.threshold ?? 5));
  };

  const handleSaveThreshold = async (event) => {
    event.preventDefault();
    const num = Math.max(0, Math.floor(Number(thresholdVal) || 0));
    setSavingThreshold(true);
    try {
      await adminApi.setThreshold({
        productId: thresholdRow.productId,
        size: thresholdRow.size,
        color: thresholdRow.color,
        threshold: num,
      });
      toast.success(`Đã cập nhật ngưỡng cảnh báo thành ${num}.`);
      setThresholdRow(null);
      loadAll();
    } catch (err) {
      toast.error(err.message || 'Không thể lưu ngưỡng cảnh báo.');
    } finally {
      setSavingThreshold(false);
    }
  };

  const visibleMovements = useMemo(() => {
    if (!search.trim()) return movements;
    const q = search.trim().toLowerCase();
    return movements.filter((m) => {
      const prod = productMap.get(String(m.productId));
      return (
        String(m.sku || '').toLowerCase().includes(q) ||
        String(prod?.name || '').toLowerCase().includes(q) ||
        String(m.note || '').toLowerCase().includes(q) ||
        String(m.reason || '').toLowerCase().includes(q)
      );
    });
  }, [movements, search, productMap]);

  return (
    <div>
      <div className="admin-page-head">
        <div>
          <h2 className="admin-page-head__title">Quản lý tồn kho &amp; Chứng từ</h2>
          <p className="admin-page-head__sub">
            Theo dõi số lượng thực tế, giữ chỗ đơn hàng (Reserved), ngưỡng cảnh báo và phiếu nhập/xuất kho.
          </p>
        </div>

        <div className="admin-page-head__actions">
          <button type="button" className="btn btn--outline btn--sm" onClick={loadAll}>
            <RefreshCw size={14} />
            Làm mới
          </button>
          <button
            type="button"
            className="btn btn--outline"
            onClick={() => setVoucherModal({ open: true, mode: 'issue', row: null })}
          >
            <ArrowUpFromLine size={16} />
            Phiếu xuất kho
          </button>
          <button
            type="button"
            className="btn btn--success"
            onClick={() => setVoucherModal({ open: true, mode: 'receipt', row: null })}
          >
            <ArrowDownToLine size={16} />
            Phiếu nhập kho
          </button>
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div>
            <div className="kpi-card__label">Tổng mã SKU</div>
            <div className="kpi-card__value">{formatNumber(summary?.skuCount ?? allRows.length)}</div>
          </div>
          <div className="kpi-card__icon kpi-card__icon--blue">
            <Boxes size={20} />
          </div>
        </div>

        <div className="kpi-card">
          <div>
            <div className="kpi-card__label">Tổng tồn vật lý</div>
            <div className="kpi-card__value">{formatNumber(summary?.totalUnits)}</div>
          </div>
          <div className="kpi-card__icon kpi-card__icon--green">
            <Layers size={20} />
          </div>
        </div>

        <div className="kpi-card">
          <div>
            <div className="kpi-card__label">Đang giữ chỗ (Reserved)</div>
            <div className="kpi-card__value">{formatNumber(summary?.reservedUnits)}</div>
          </div>
          <div className="kpi-card__icon kpi-card__icon--purple">
            <Lock size={20} />
          </div>
        </div>

        <div className="kpi-card">
          <div>
            <div className="kpi-card__label">SKU sắp hết / Hết hàng</div>
            <div className="kpi-card__value">
              {formatNumber(summary?.lowCount)} / {formatNumber(summary?.outCount)}
            </div>
          </div>
          <div className="kpi-card__icon kpi-card__icon--red">
            <AlertTriangle size={20} />
          </div>
        </div>
      </div>

      <div className="admin-filter-bar">
        <div className="tabs">
          <button
            type="button"
            className={`tab-btn ${statusTab === 'all' ? 'tab-btn--active' : ''}`}
            onClick={() => switchTab('all')}
          >
            Tất cả SKU
          </button>
          <button
            type="button"
            className={`tab-btn ${statusTab === 'low' ? 'tab-btn--active' : ''}`}
            onClick={() => switchTab('low')}
          >
            Sắp hết ({formatNumber(summary?.lowCount)})
          </button>
          <button
            type="button"
            className={`tab-btn ${statusTab === 'out' ? 'tab-btn--active' : ''}`}
            onClick={() => switchTab('out')}
          >
            Hết hàng ({formatNumber(summary?.outCount)})
          </button>
          <button
            type="button"
            className={`tab-btn ${statusTab === 'movements' ? 'tab-btn--active' : ''}`}
            onClick={() => switchTab('movements')}
          >
            <History size={14} />
            Lịch sử biến động kho
          </button>
        </div>

        <div className="search-box">
          <Search size={16} />
          <input
            type="search"
            className="input"
            placeholder="Tìm theo SKU, sản phẩm, màu sắc..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {loading ? (
        <Spinner label="Đang đồng bộ dữ liệu tồn kho..." />
      ) : statusTab === 'movements' ? (
        visibleMovements.length === 0 ? (
          <EmptyState
            icon={History}
            title="Chưa có lịch sử biến động kho"
            description="Các bút toán nhập kho, xuất kho và trừ kho đơn hàng sẽ được ghi lại tại đây."
          />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Thời gian</th>
                  <th>Loại biến động</th>
                  <th>SKU / Sản phẩm</th>
                  <th>Phân loại</th>
                  <th className="text-right">Thay đổi</th>
                  <th className="text-right">Tồn sau GD</th>
                  <th>Ghi chú / Người thực hiện</th>
                </tr>
              </thead>
              <tbody>
                {visibleMovements.map((m) => {
                  const prod = productMap.get(String(m.productId));
                  const reasonMeta = MOVEMENT_REASON[m.reason] || {
                    label: m.reason,
                    tone: 'neutral',
                  };
                  const delta = Number(m.delta || 0);
                  return (
                    <tr key={m.id}>
                      <td style={{ fontSize: '0.8rem', color: '#64748b' }}>
                        {formatDate(m.createdAt)}
                      </td>
                      <td>
                        <Badge tone={reasonMeta.tone}>{reasonMeta.label}</Badge>
                      </td>
                      <td>
                        <div className="mono" style={{ fontWeight: 600 }}>
                          {m.sku || String(m.productId).slice(-6)}
                        </div>
                        {prod && (
                          <div className="text-muted" style={{ fontSize: '0.76rem' }}>
                            {prod.name}
                          </div>
                        )}
                      </td>
                      <td>
                        {m.color} · Size {m.size}
                      </td>
                      <td
                        className="text-right"
                        style={{
                          fontWeight: 700,
                          color: delta >= 0 ? '#16a34a' : '#dc2626',
                        }}
                      >
                        {delta > 0 ? `+${delta}` : delta}
                      </td>
                      <td className="text-right" style={{ fontWeight: 600 }}>
                        {formatNumber(m.quantityAfter)}
                      </td>
                      <td style={{ fontSize: '0.82rem' }}>
                        <div>{m.note || m.reference || '—'}</div>
                        {(m.actor || m.actorId) && (
                          <div className="text-muted" style={{ fontSize: '0.74rem' }}>
                            Actor: {m.actor || m.actorId}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      ) : rows.length === 0 ? (
        <EmptyState
          icon={Boxes}
          title="Không tìm thấy dòng tồn kho nào"
          description="Thử chuyển sang tab Tất cả SKU hoặc lập phiếu nhập kho mới."
        />
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>SKU</th>
                <th>Sản phẩm</th>
                <th>Phân loại</th>
                <th className="text-right">Tồn thực tế</th>
                <th className="text-right">Giữ chỗ</th>
                <th className="text-right">Khả dụng</th>
                <th className="text-right">Ngưỡng</th>
                <th className="text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const prod = productMap.get(String(row.productId));
                const avail = Number(row.available ?? 0);
                const threshold = Number(row.threshold ?? 5);
                const statusTone =
                  avail <= 0 ? 'danger' : avail <= threshold ? 'warning' : 'success';

                return (
                  <tr key={row.sku || `${row.productId}-${row.size}-${row.color}`}>
                    <td className="mono" style={{ fontWeight: 600 }}>
                      {row.sku || `${prod?.code || String(row.productId).slice(-5)}-${row.size}`}
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>
                        {row.productName || prod?.name || `SP #${String(row.productId).slice(-6)}`}
                      </div>
                      <div className="mono text-muted" style={{ fontSize: '0.72rem' }}>
                        ID: {String(row.productId).slice(-8)}
                      </div>
                    </td>
                    <td>
                      <span
                        style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                      >
                        <span
                          className="color-swatch color-swatch--sm"
                          style={{ backgroundColor: resolveColorHex(row.color) }}
                        />
                        {row.color} · <strong>{row.size}</strong>
                      </span>
                    </td>
                    <td className="text-right">{formatNumber(row.quantity)}</td>
                    <td className="text-right text-muted">{formatNumber(row.reserved)}</td>
                    <td className="text-right">
                      <Badge tone={statusTone}>{formatNumber(avail)}</Badge>
                    </td>
                    <td className="text-right">
                      <button
                        type="button"
                        className="btn btn--ghost btn--sm"
                        onClick={() => openThresholdModal(row)}
                        title="Chỉnh ngưỡng cảnh báo"
                      >
                        {threshold} <Settings2 size={13} />
                      </button>
                    </td>
                    <td className="text-right">
                      <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                        <button
                          type="button"
                          className="btn btn--outline btn--sm"
                          onClick={() =>
                            setVoucherModal({ open: true, mode: 'receipt', row })
                          }
                        >
                          + Nhập
                        </button>
                        <button
                          type="button"
                          className="btn btn--ghost btn--sm"
                          disabled={avail <= 0}
                          onClick={() =>
                            setVoucherModal({ open: true, mode: 'issue', row })
                          }
                        >
                          - Xuất
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <WarehouseVoucherModal
        open={voucherModal.open}
        mode={voucherModal.mode}
        initialRow={voucherModal.row}
        onClose={() => setVoucherModal((s) => ({ ...s, open: false }))}
        products={products}
        stockMap={stockMap}
        onCompleted={loadAll}
      />

      {/* Threshold Edit Modal */}
      <Modal
        open={Boolean(thresholdRow)}
        onClose={() => setThresholdRow(null)}
        title="Cấu hình ngưỡng cảnh báo tồn kho"
        subtitle={
          thresholdRow
            ? `${thresholdRow.sku || ''} (${thresholdRow.color} · Size ${thresholdRow.size})`
            : ''
        }
        size="sm"
        footer={
          <>
            <button type="button" className="btn btn--ghost" onClick={() => setThresholdRow(null)}>
              Hủy
            </button>
            <button
              type="submit"
              form="threshold-form"
              className="btn btn--blue"
              disabled={savingThreshold}
            >
              {savingThreshold ? 'Đang lưu...' : 'Lưu ngưỡng'}
            </button>
          </>
        }
      >
        <form id="threshold-form" className="form-stack" onSubmit={handleSaveThreshold}>
          <div className="field">
            <label className="field__label" htmlFor="threshold-input">
              Ngưỡng cảnh báo sắp hết hàng
            </label>
            <input
              id="threshold-input"
              type="number"
              min="0"
              max="1000"
              className="input"
              value={thresholdVal}
              onChange={(e) => setThresholdVal(e.target.value)}
            />
            <span className="field__hint">
              Khi số lượng khả dụng ≤ ngưỡng này, SKU sẽ hiển thị trong danh sách Cảnh báo sắp hết.
            </span>
          </div>
        </form>
      </Modal>
    </div>
  );
}
