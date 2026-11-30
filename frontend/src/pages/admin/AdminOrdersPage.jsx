import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Eye, RefreshCw, Search, ShoppingBag } from 'lucide-react';
import { adminApi } from '../../api/services.js';
import OrderTimeline from '../../components/store/OrderTimeline.jsx';
import Badge from '../../components/ui/Badge.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import Modal from '../../components/ui/Modal.jsx';
import Pagination from '../../components/ui/Pagination.jsx';
import Spinner from '../../components/ui/Spinner.jsx';
import { useConfirm } from '../../context/ConfirmContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import {
  FALLBACK_IMAGE,
  ORDER_STATUS,
  ORDER_TRANSITIONS,
  PAYMENT_METHOD,
  PAYMENT_STATUS,
  TRANSITION_ACTION_LABEL,
  formatDate,
  formatMoney,
} from '../../utils/format.js';

const STATUS_TABS = [
  { key: '', label: 'Tất cả' },
  { key: 'PENDING', label: 'Chờ duyệt' },
  { key: 'CONFIRMED', label: 'Đã duyệt' },
  { key: 'SHIPPING', label: 'Đang giao' },
  { key: 'COMPLETED', label: 'Hoàn tất' },
  { key: 'CANCELLED', label: 'Đã hủy' },
];

export default function AdminOrdersPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const confirm = useConfirm();
  const toast = useToast();

  const statusFilter = searchParams.get('status') || '';
  const page = Math.max(1, Number(searchParams.get('page')) || 1);
  const querySearch = searchParams.get('search') || '';

  const [searchInput, setSearchInput] = useState(querySearch);
  const [data, setData] = useState({ items: [], total: 0, page: 1, pages: 1 });
  const [loading, setLoading] = useState(true);

  const [selectedOrder, setSelectedOrder] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [updating, setUpdating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminApi.orders({
        status: statusFilter,
        search: querySearch,
        page,
        limit: 15,
      });
      if (Array.isArray(res)) {
        setData({ items: res, total: res.length, page: 1, pages: 1 });
      } else {
        setData({
          items: res?.items || [],
          total: res?.total ?? 0,
          page: res?.page ?? page,
          pages: res?.pages ?? 1,
        });
      }
    } catch (err) {
      toast.error(err.message || 'Không thể tải danh sách đơn hàng.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, querySearch, page, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const setParam = (patch) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(patch).forEach(([k, v]) => {
      if (!v) next.delete(k);
      else next.set(k, String(v));
    });
    if (!('page' in patch)) next.delete('page');
    setSearchParams(next);
  };

  const openOrderDetail = async (order) => {
    setSelectedOrder(order);
    setDetailLoading(true);
    try {
      const full = await adminApi.order(order.id);
      setSelectedOrder(full);
    } catch (err) {
      toast.error(err.message || 'Không thể tải chi tiết đơn hàng.');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleTransition = async (order, nextStatus) => {
    const isCancel = nextStatus === 'CANCELLED';
    const actionLabel = TRANSITION_ACTION_LABEL[nextStatus] || nextStatus;
    const res = await confirm({
      title: `${actionLabel} — #${order.code || String(order.id).slice(0, 8)}`,
      message: isCancel
        ? 'Hủy đơn sẽ tự động giải phóng tồn kho giữ chỗ (và hoàn tiền VNPay nếu đã thu).'
        : `Xác nhận chuyển trạng thái đơn hàng sang "${ORDER_STATUS[nextStatus]?.label}"?`,
      confirmText: actionLabel,
      danger: isCancel,
      input: {
        label: isCancel ? 'Lý do hủy đơn *' : 'Ghi chú vận hành (tùy chọn)',
        placeholder: isCancel
          ? 'Nhập lý do hủy đơn...'
          : 'Ví dụ: Đã bàn giao cho đơn vị vận chuyển GHTK...',
        required: isCancel,
        requiredMessage: 'Vui lòng nhập lý do hủy đơn.',
      },
    });

    if (!res?.confirmed) return;

    setUpdating(true);
    try {
      const updated = await adminApi.updateOrderStatus(
        order.id,
        nextStatus,
        res.value || undefined,
      );
      toast.success(`Đã cập nhật trạng thái đơn sang "${ORDER_STATUS[nextStatus]?.label}".`);
      setSelectedOrder(updated);
      load();
    } catch (err) {
      toast.error(err.message || 'Không thể cập nhật trạng thái đơn hàng.');
    } finally {
      setUpdating(false);
    }
  };

  return (
    <div>
      <div className="admin-page-head">
        <div>
          <h2 className="admin-page-head__title">Quản lý đơn hàng</h2>
          <p className="admin-page-head__sub">
            Duyệt đơn, điều phối giao vận và theo dõi lịch sử trạng thái toàn hệ thống.
          </p>
        </div>
        <button type="button" className="btn btn--outline btn--sm" onClick={load}>
          <RefreshCw size={14} />
          Làm mới
        </button>
      </div>

      <div className="admin-filter-bar">
        <div className="tabs">
          {STATUS_TABS.map((t) => (
            <button
              key={t.key || 'all'}
              type="button"
              className={`tab-btn ${statusFilter === t.key ? 'tab-btn--active' : ''}`}
              onClick={() => setParam({ status: t.key })}
            >
              {t.label}
            </button>
          ))}
        </div>

        <form
          className="search-box"
          onSubmit={(e) => {
            e.preventDefault();
            setParam({ search: searchInput.trim() });
          }}
        >
          <Search size={16} />
          <input
            type="search"
            className="input"
            placeholder="Tìm theo mã đơn, email, số điện thoại..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
        </form>
      </div>

      {loading ? (
        <Spinner label="Đang tải danh sách đơn hàng..." />
      ) : data.items.length === 0 ? (
        <EmptyState
          icon={ShoppingBag}
          title="Không tìm thấy đơn hàng"
          description="Không có đơn hàng nào khớp với bộ lọc hoặc từ khóa hiện tại."
        />
      ) : (
        <>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Mã đơn</th>
                  <th>Khách hàng</th>
                  <th>Thanh toán</th>
                  <th>Trạng thái</th>
                  <th className="text-right">Tổng tiền</th>
                  <th>Ngày tạo</th>
                  <th className="text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((order) => {
                  const st = ORDER_STATUS[order.status] || { label: order.status, tone: 'neutral' };
                  const paySt = PAYMENT_STATUS[order.paymentStatus] || {
                    label: order.paymentStatus,
                    tone: 'neutral',
                  };
                  const transitions = ORDER_TRANSITIONS[order.status] || [];

                  return (
                    <tr key={order.id}>
                      <td>
                        <button
                          type="button"
                          className="mono"
                          style={{ fontWeight: 700, color: '#2563eb' }}
                          onClick={() => openOrderDetail(order)}
                        >
                          #{order.code || String(order.id).slice(0, 8).toUpperCase()}
                        </button>
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>
                          {order.customerName || order.userEmail}
                        </div>
                        <div className="text-muted" style={{ fontSize: '0.78rem' }}>
                          {order.userEmail}
                          {order.phone ? ` · ${order.phone}` : ''}
                        </div>
                      </td>
                      <td>
                        <div style={{ fontSize: '0.8rem', fontWeight: 600, marginBottom: 2 }}>
                          {order.paymentMethod}
                        </div>
                        <Badge tone={paySt.tone}>{paySt.label}</Badge>
                      </td>
                      <td>
                        <Badge tone={st.tone}>{st.label}</Badge>
                      </td>
                      <td className="text-right" style={{ fontWeight: 700 }}>
                        {formatMoney(order.total)}
                      </td>
                      <td style={{ fontSize: '0.82rem', color: '#64748b' }}>
                        {formatDate(order.createdAt)}
                      </td>
                      <td className="text-right">
                        <div
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.4rem',
                            flexWrap: 'wrap',
                            justifyContent: 'flex-end',
                          }}
                        >
                          {transitions.map((nextSt) => (
                            <button
                              key={nextSt}
                              type="button"
                              disabled={updating}
                              className={`btn btn--sm ${
                                nextSt === 'CANCELLED'
                                  ? 'btn--danger-outline'
                                  : nextSt === 'COMPLETED'
                                    ? 'btn--success'
                                    : 'btn--blue'
                              }`}
                              onClick={() => handleTransition(order, nextSt)}
                            >
                              {TRANSITION_ACTION_LABEL[nextSt]}
                            </button>
                          ))}
                          <button
                            type="button"
                            className="btn btn--outline btn--sm"
                            onClick={() => openOrderDetail(order)}
                          >
                            <Eye size={14} />
                            Chi tiết
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <Pagination
            page={data.page}
            pages={data.pages}
            total={data.total}
            onChange={(p) => setParam({ page: p })}
          />
        </>
      )}

      {/* Order Detail Drawer */}
      <Modal
        open={Boolean(selectedOrder)}
        onClose={() => setSelectedOrder(null)}
        title={
          selectedOrder
            ? `Đơn hàng #${selectedOrder.code || String(selectedOrder.id).slice(0, 8).toUpperCase()}`
            : 'Chi tiết đơn hàng'
        }
        subtitle={selectedOrder ? `Khách hàng: ${selectedOrder.userEmail}` : ''}
        variant="drawer"
        footer={
          selectedOrder && (
            <div style={{ display: 'flex', gap: '0.5rem', width: '100%', justifyContent: 'space-between' }}>
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => setSelectedOrder(null)}
              >
                Đóng
              </button>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                {(ORDER_TRANSITIONS[selectedOrder.status] || []).map((nextSt) => (
                  <button
                    key={nextSt}
                    type="button"
                    disabled={updating}
                    className={`btn ${
                      nextSt === 'CANCELLED'
                        ? 'btn--danger'
                        : nextSt === 'COMPLETED'
                          ? 'btn--success'
                          : 'btn--blue'
                    }`}
                    onClick={() => handleTransition(selectedOrder, nextSt)}
                  >
                    {TRANSITION_ACTION_LABEL[nextSt]}
                  </button>
                ))}
              </div>
            </div>
          )
        }
      >
        {detailLoading ? (
          <Spinner label="Đang tải chi tiết..." />
        ) : (
          selectedOrder && (
            <div className="form-stack">
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <Badge tone={ORDER_STATUS[selectedOrder.status]?.tone || 'neutral'}>
                  {ORDER_STATUS[selectedOrder.status]?.label || selectedOrder.status}
                </Badge>
                <Badge tone={PAYMENT_STATUS[selectedOrder.paymentStatus]?.tone || 'neutral'}>
                  {PAYMENT_STATUS[selectedOrder.paymentStatus]?.label ||
                    selectedOrder.paymentStatus}
                </Badge>
                <Badge tone="neutral">
                  {PAYMENT_METHOD[selectedOrder.paymentMethod] || selectedOrder.paymentMethod}
                </Badge>
              </div>

              <OrderTimeline
                status={selectedOrder.status}
                cancelReason={selectedOrder.cancelReason}
                history={selectedOrder.history}
              />

              <div className="admin-card" style={{ padding: '1rem' }}>
                <h4 style={{ fontSize: '0.88rem', fontWeight: 600, marginBottom: '0.5rem' }}>
                  Thông tin giao nhận
                </h4>
                <div style={{ fontSize: '0.85rem', display: 'grid', gap: '0.3rem' }}>
                  <div>
                    <strong>Người nhận:</strong> {selectedOrder.customerName || '—'}
                  </div>
                  <div>
                    <strong>Điện thoại:</strong> {selectedOrder.phone || '—'}
                  </div>
                  <div>
                    <strong>Địa chỉ:</strong> {selectedOrder.shippingAddress || '—'}
                  </div>
                  {selectedOrder.note && (
                    <div>
                      <strong>Ghi chú KH:</strong> {selectedOrder.note}
                    </div>
                  )}
                </div>
              </div>

              <div>
                <h4 style={{ fontSize: '0.88rem', fontWeight: 600, marginBottom: '0.6rem' }}>
                  Danh sách sản phẩm ({(selectedOrder.items || []).length})
                </h4>
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Sản phẩm</th>
                        <th>SL</th>
                        <th className="text-right">Thành tiền</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(selectedOrder.items || []).map((it, idx) => (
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
                              <div>
                                <div style={{ fontWeight: 600 }}>
                                  {it.productName || it.name}
                                </div>
                                <div className="text-muted" style={{ fontSize: '0.76rem' }}>
                                  {it.color} · Size {it.size} {it.sku ? `· ${it.sku}` : ''}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td>×{it.quantity}</td>
                          <td className="text-right" style={{ fontWeight: 600 }}>
                            {formatMoney(
                              it.lineTotal ??
                                Number(it.unitPrice ?? it.price) * Number(it.quantity),
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="admin-card" style={{ padding: '1rem' }}>
                <div className="summary-row">
                  <span>Tạm tính</span>
                  <span>{formatMoney(selectedOrder.subtotal ?? selectedOrder.total)}</span>
                </div>
                <div className="summary-row">
                  <span>Phí giao hàng</span>
                  <span>{formatMoney(selectedOrder.shippingFee || 0)}</span>
                </div>
                <div className="summary-row summary-row--total">
                  <span>Tổng thanh toán</span>
                  <span>{formatMoney(selectedOrder.total)}</span>
                </div>
              </div>
            </div>
          )
        )}
      </Modal>
    </div>
  );
}
