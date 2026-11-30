import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
  Truck,
} from 'lucide-react';
import { useCart } from '../../context/CartContext.jsx';
import { useConfirm } from '../../context/ConfirmContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import Spinner from '../../components/ui/Spinner.jsx';
import {
  FALLBACK_IMAGE,
  FREE_SHIPPING_THRESHOLD,
  STANDARD_SHIPPING_FEE,
  formatMoney,
} from '../../utils/format.js';

export default function CartPage() {
  const { cart, loading, setQuantity, removeItem, clear } = useCart();
  const confirm = useConfirm();
  const toast = useToast();
  const navigate = useNavigate();
  const [busyKey, setBusyKey] = useState('');

  const items = cart?.items || [];
  const subtotal =
    cart?.subtotal ??
    items.reduce((sum, item) => sum + Number(item.price || 0) * Number(item.quantity || 0), 0);
  const shippingFee =
    items.length === 0
      ? 0
      : cart?.shippingFee ?? (subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : STANDARD_SHIPPING_FEE);
  const total = cart?.total ?? subtotal + shippingFee;

  const remainingForFreeShip = Math.max(0, FREE_SHIPPING_THRESHOLD - subtotal);
  const freeShipPercent = Math.min(100, Math.round((subtotal / FREE_SHIPPING_THRESHOLD) * 100));

  const hasStockConflict = items.some(
    (it) => typeof it.available === 'number' && (it.available <= 0 || it.quantity > it.available),
  );

  const handleQtyChange = async (item, nextQty) => {
    const itemKey = item.key || `${item.productId}|${item.size}|${item.color}`;
    setBusyKey(itemKey);
    try {
      await setQuantity({
        productId: item.productId,
        size: item.size,
        color: item.color,
        quantity: nextQty,
      });
    } catch (err) {
      toast.error(err.message || 'Không thể cập nhật số lượng.');
    } finally {
      setBusyKey('');
    }
  };

  const handleRemove = async (item) => {
    const itemKey = item.key || `${item.productId}|${item.size}|${item.color}`;
    setBusyKey(itemKey);
    try {
      await removeItem(itemKey);
      toast.info(`Đã xóa "${item.name}" khỏi giỏ hàng.`);
    } catch (err) {
      toast.error(err.message || 'Không thể xóa sản phẩm.');
    } finally {
      setBusyKey('');
    }
  };

  const handleClearCart = async () => {
    const ok = await confirm({
      title: 'Làm trống giỏ hàng',
      message: 'Bạn có chắc chắn muốn xóa toàn bộ sản phẩm trong giỏ hàng?',
      confirmText: 'Xóa tất cả',
      danger: true,
    });
    if (!ok) return;
    try {
      await clear();
      toast.info('Đã làm trống giỏ hàng.');
    } catch (err) {
      toast.error(err.message || 'Không thể xóa giỏ hàng.');
    }
  };

  if (loading && items.length === 0) {
    return <Spinner label="Đang đồng bộ giỏ hàng..." />;
  }

  return (
    <div className="container page-section">
      <div
        className="page-header"
        style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: '1rem' }}
      >
        <div>
          <h1 className="page-header__title">Giỏ hàng của bạn</h1>
          <p className="page-header__sub">
            {items.length > 0
              ? `Hiện có ${cart.count || items.length} sản phẩm trong giỏ hàng.`
              : 'Chưa có sản phẩm nào trong giỏ hàng.'}
          </p>
        </div>

        {items.length > 0 && (
          <button type="button" className="btn btn--ghost btn--sm" onClick={handleClearCart}>
            <Trash2 size={15} aria-hidden="true" />
            Xóa toàn bộ
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon={ShoppingBag}
          title="Giỏ hàng đang trống"
          description="Hãy khám phá các thiết kế tối giản mới nhất của ATELIER và chọn sản phẩm phù hợp với bạn."
          action={
            <Link to="/shop" className="btn btn--primary btn--editorial">
              Tiếp tục mua sắm
            </Link>
          }
        />
      ) : (
        <div className="two-col-layout">
          <div className="cart-list">
            {items.map((item) => {
              const itemKey = item.key || `${item.productId}|${item.size}|${item.color}`;
              const isBusy = busyKey === itemKey;
              const maxAllowed =
                typeof item.available === 'number' && item.available > 0 ? item.available : 99;
              const overStock =
                typeof item.available === 'number' && item.quantity > item.available;
              const outOfStock = typeof item.available === 'number' && item.available <= 0;

              return (
                <article key={itemKey} className="cart-item">
                  <Link to={`/products/${item.productId}`} className="cart-item__img">
                    <img
                      src={item.image || FALLBACK_IMAGE}
                      alt={item.name}
                      onError={(e) => {
                        e.currentTarget.src = FALLBACK_IMAGE;
                      }}
                    />
                  </Link>

                  <div>
                    <Link to={`/products/${item.productId}`} className="cart-item__title">
                      {item.name}
                    </Link>
                    <div className="cart-item__variant">
                      {item.color} · Size {item.size}
                      {item.sku ? ` · ${item.sku}` : ''}
                    </div>
                    <div className="cart-item__price">{formatMoney(item.price)}</div>

                    {outOfStock ? (
                      <div
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                          marginTop: 6,
                          color: 'var(--color-danger)',
                          fontSize: '0.78rem',
                          fontWeight: 600,
                        }}
                      >
                        <AlertTriangle size={14} />
                        Phiên bản này hiện đã hết hàng — vui lòng xóa để đặt đơn.
                      </div>
                    ) : overStock ? (
                      <div
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                          marginTop: 6,
                          color: 'var(--color-warning)',
                          fontSize: '0.78rem',
                          fontWeight: 600,
                        }}
                      >
                        <AlertTriangle size={14} />
                        Kho chỉ còn {item.available} sản phẩm — vui lòng giảm số lượng.
                      </div>
                    ) : typeof item.available === 'number' && item.available <= 5 ? (
                      <div
                        style={{
                          marginTop: 6,
                          color: 'var(--color-warning)',
                          fontSize: '0.76rem',
                        }}
                      >
                        Sắp hết hàng (còn {item.available})
                      </div>
                    ) : null}
                  </div>

                  <div className="cart-item__controls">
                    <div className="cart-item__total">
                      {formatMoney(item.lineTotal ?? item.price * item.quantity)}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <div className="qty-stepper" style={{ height: 36 }}>
                        <button
                          type="button"
                          className="qty-stepper__btn"
                          style={{ width: 32 }}
                          disabled={isBusy || item.quantity <= 1}
                          onClick={() => handleQtyChange(item, item.quantity - 1)}
                          aria-label="Giảm số lượng"
                        >
                          <Minus size={14} />
                        </button>
                        <span className="qty-stepper__val" style={{ minWidth: 32, fontSize: '0.84rem' }}>
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          className="qty-stepper__btn"
                          style={{ width: 32 }}
                          disabled={isBusy || item.quantity >= maxAllowed}
                          onClick={() => handleQtyChange(item, item.quantity + 1)}
                          aria-label="Tăng số lượng"
                        >
                          <Plus size={14} />
                        </button>
                      </div>

                      <button
                        type="button"
                        className="icon-btn"
                        disabled={isBusy}
                        onClick={() => handleRemove(item)}
                        aria-label={`Xóa ${item.name}`}
                        title="Xóa khỏi giỏ"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          <aside className="summary-card" aria-label="Tóm tắt đơn hàng">
            <h2 className="summary-card__title">Tóm tắt đơn hàng</h2>

            <div className="shipping-meter">
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <Truck size={15} aria-hidden="true" />
                {remainingForFreeShip === 0 ? (
                  <span style={{ color: 'var(--color-success)', fontWeight: 600 }}>
                    Bạn đã được miễn phí vận chuyển!
                  </span>
                ) : (
                  <span>
                    Mua thêm <strong>{formatMoney(remainingForFreeShip)}</strong> để được{' '}
                    <strong>miễn phí giao hàng</strong>
                  </span>
                )}
              </div>
              <div className="shipping-meter__bar">
                <div
                  className={`shipping-meter__fill ${
                    remainingForFreeShip === 0 ? 'shipping-meter__fill--done' : ''
                  }`}
                  style={{ width: `${freeShipPercent}%` }}
                />
              </div>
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
              <span>Tổng thanh toán</span>
              <span>{formatMoney(total)}</span>
            </div>

            <button
              type="button"
              className="btn btn--primary btn--lg btn--block btn--editorial"
              style={{ marginTop: '1.25rem' }}
              disabled={hasStockConflict}
              onClick={() => navigate('/checkout')}
            >
              Tiến hành đặt hàng
              <ArrowRight size={16} aria-hidden="true" />
            </button>

            {hasStockConflict && (
              <p className="field__error" style={{ marginTop: '0.6rem', textAlign: 'center' }}>
                Vui lòng điều chỉnh sản phẩm vượt tồn kho trước khi đặt hàng.
              </p>
            )}

            <Link
              to="/shop"
              className="btn btn--ghost btn--sm btn--block"
              style={{ marginTop: '0.5rem' }}
            >
              Tiếp tục mua sắm
            </Link>
          </aside>
        </div>
      )}
    </div>
  );
}
