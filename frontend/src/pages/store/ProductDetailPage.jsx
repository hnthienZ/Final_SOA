import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  ChevronRight,
  Minus,
  Plus,
  RefreshCw,
  Ruler,
  ShieldCheck,
  ShoppingBag,
  Truck,
} from 'lucide-react';
import { catalogApi } from '../../api/services.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useCart } from '../../context/CartContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import Modal from '../../components/ui/Modal.jsx';
import Spinner from '../../components/ui/Spinner.jsx';
import {
  FALLBACK_IMAGE,
  SIZE_ORDER,
  formatMoney,
  resolveColorHex,
  sortSizes,
} from '../../utils/format.js';

export default function ProductDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { isAuthenticated } = useAuth();
  const { addItem } = useCart();
  const toast = useToast();

  const [product, setProduct] = useState(null);
  const [stockRows, setStockRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [selectedColor, setSelectedColor] = useState('');
  const [selectedSize, setSelectedSize] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [sizeGuideOpen, setSizeGuideOpen] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setActiveImageIdx(0);

    Promise.all([
      catalogApi.product(id),
      catalogApi.stock(id).catch(() => []),
    ])
      .then(([prod, stock]) => {
        if (!active) return;
        setProduct(prod);
        const rows = Array.isArray(stock) ? stock : [];
        setStockRows(rows);

        const variants = prod?.variants || [];
        if (variants.length > 0) {
          // Prefer a variant that currently has stock
          const inStockVariant =
            variants.find((v) => {
              const s = rows.find((r) => r.size === v.size && r.color === v.color);
              return s ? Number(s.available) > 0 : true;
            }) || variants[0];
          setSelectedColor(inStockVariant.color || '');
          setSelectedSize(inStockVariant.size || '');
        }
        setQuantity(1);
      })
      .catch((err) => {
        if (active) setError(err.message || 'Không tìm thấy sản phẩm.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [id]);

  const images = useMemo(() => {
    if (!product) return [FALLBACK_IMAGE];
    const list = product.images?.length
      ? product.images
      : product.image
        ? [product.image]
        : [FALLBACK_IMAGE];
    return list;
  }, [product]);

  const colorOptions = useMemo(() => {
    const map = new Map();
    (product?.variants || []).forEach((v) => {
      if (v.color && !map.has(v.color)) {
        map.set(v.color, resolveColorHex(v.color, v.colorHex));
      }
    });
    return [...map.entries()].map(([name, hex]) => ({ name, hex }));
  }, [product]);

  const allSizes = useMemo(() => {
    const unique = new Set((product?.variants || []).map((v) => v.size).filter(Boolean));
    const merged = unique.size ? [...unique] : SIZE_ORDER.slice(0, 4);
    return sortSizes(merged);
  }, [product]);

  // Sizes available in variants for the currently selected color
  const validSizesForColor = useMemo(() => {
    const set = new Set();
    (product?.variants || []).forEach((v) => {
      if (!selectedColor || v.color === selectedColor) {
        set.add(v.size);
      }
    });
    return set;
  }, [product, selectedColor]);

  // Keep selectedSize valid whenever selectedColor changes
  useEffect(() => {
    if (!product?.variants?.length) return;
    if (selectedSize && validSizesForColor.has(selectedSize)) return;
    const firstValid = allSizes.find((sz) => validSizesForColor.has(sz));
    if (firstValid) setSelectedSize(firstValid);
  }, [selectedColor, validSizesForColor, allSizes, selectedSize, product]);

  const selectedVariant = useMemo(
    () =>
      (product?.variants || []).find(
        (v) => v.color === selectedColor && v.size === selectedSize,
      ) || null,
    [product, selectedColor, selectedSize],
  );

  const currentStock = useMemo(() => {
    if (!selectedSize || !selectedColor) return null;
    const match = stockRows.find(
      (r) => r.size === selectedSize && r.color === selectedColor,
    );
    if (!match) return { available: 0, sku: selectedVariant?.sku };
    return match;
  }, [stockRows, selectedSize, selectedColor, selectedVariant]);

  const availableQty = Number(currentStock?.available ?? 0);

  useEffect(() => {
    if (availableQty > 0 && quantity > availableQty) {
      setQuantity(availableQty);
    } else if (availableQty > 0 && quantity < 1) {
      setQuantity(1);
    }
  }, [availableQty, quantity]);

  const handleAdd = async (buyNow = false) => {
    if (!isAuthenticated) {
      toast.info('Vui lòng đăng nhập để thêm sản phẩm vào giỏ hàng.');
      navigate('/login', { state: { from: location.pathname } });
      return;
    }
    if (!selectedColor || !selectedSize) {
      toast.error('Vui lòng chọn màu sắc và kích cỡ.');
      return;
    }
    if (availableQty <= 0) {
      toast.error('Phiên bản này hiện đã hết hàng.');
      return;
    }

    setSubmitting(true);
    try {
      await addItem({
        productId: product._id || product.id,
        size: selectedSize,
        color: selectedColor,
        quantity,
      });
      if (buyNow) {
        navigate('/checkout');
      } else {
        toast.success(`Đã thêm "${product.name}" (${selectedColor} · ${selectedSize}) vào giỏ hàng.`);
      }
    } catch (err) {
      toast.error(err.message || 'Không thể thêm vào giỏ hàng.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <Spinner label="Đang tải thông tin sản phẩm..." />;

  if (error || !product) {
    return (
      <div className="container page-section">
        <EmptyState
          title="Không tìm thấy sản phẩm"
          description={error || 'Thiết kế này không tồn tại hoặc đã ngừng kinh doanh.'}
          action={
            <Link to="/shop" className="btn btn--primary">
              Quay lại cửa hàng
            </Link>
          }
        />
      </div>
    );
  }

  const displaySku = currentStock?.sku || selectedVariant?.sku || product.code || 'ATELIER';

  return (
    <div className="container pdp">
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link to="/">Trang chủ</Link>
        <ChevronRight size={14} aria-hidden="true" />
        <Link to="/shop">Cửa hàng</Link>
        {product.category && (
          <>
            <ChevronRight size={14} aria-hidden="true" />
            <Link to={`/shop?category=${encodeURIComponent(product.category)}`}>
              {product.category}
            </Link>
          </>
        )}
        <ChevronRight size={14} aria-hidden="true" />
        <span style={{ color: 'var(--text-primary)', fontWeight: 500 }}>{product.name}</span>
      </nav>

      <div className="pdp__grid">
        {/* Image Gallery */}
        <div className="pdp-gallery">
          <div className="pdp-gallery__thumbs" role="tablist" aria-label="Ảnh sản phẩm">
            {images.map((imgUrl, idx) => (
              <button
                key={`${imgUrl}-${idx}`}
                type="button"
                role="tab"
                aria-selected={activeImageIdx === idx}
                className={`pdp-gallery__thumb ${
                  activeImageIdx === idx ? 'pdp-gallery__thumb--active' : ''
                }`}
                onClick={() => setActiveImageIdx(idx)}
              >
                <img
                  src={imgUrl}
                  alt={`${product.name} góc ${idx + 1}`}
                  onError={(e) => {
                    e.currentTarget.src = FALLBACK_IMAGE;
                  }}
                />
              </button>
            ))}
          </div>

          <div className="pdp-gallery__main">
            <img
              src={images[activeImageIdx] || FALLBACK_IMAGE}
              alt={product.name}
              onError={(e) => {
                e.currentTarget.src = FALLBACK_IMAGE;
              }}
            />
          </div>
        </div>

        {/* Product Details & Purchase Controls */}
        <div className="pdp-info">
          <div className="pdp-info__meta">
            <span>{product.category || 'Essential'}</span>
            <span>·</span>
            <span className="mono">SKU: {displaySku}</span>
          </div>

          <h1 className="pdp-info__title">{product.name}</h1>
          <div className="pdp-info__price">{formatMoney(product.price)}</div>

          {(product.material || product.description) && (
            <div className="pdp-info__desc">
              {product.material && (
                <div style={{ marginBottom: '0.5rem', fontWeight: 500, color: 'var(--text-primary)' }}>
                  Chất liệu: <span style={{ fontWeight: 400 }}>{product.material}</span>
                </div>
              )}
              {product.description && <p>{product.description}</p>}
            </div>
          )}

          {/* Color Swatches */}
          {colorOptions.length > 0 && (
            <div className="pdp-selector">
              <div className="pdp-selector__head">
                <span className="pdp-selector__label">
                  Màu sắc: <strong>{selectedColor}</strong>
                </span>
              </div>
              <div className="pdp-swatches">
                {colorOptions.map((c) => (
                  <button
                    key={c.name}
                    type="button"
                    className={`pdp-color-btn ${
                      selectedColor === c.name ? 'pdp-color-btn--active' : ''
                    }`}
                    onClick={() => setSelectedColor(c.name)}
                  >
                    <span
                      className="color-swatch color-swatch--sm"
                      style={{ backgroundColor: c.hex }}
                      aria-hidden="true"
                    />
                    <span>{c.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Size Selector */}
          {allSizes.length > 0 && (
            <div className="pdp-selector">
              <div className="pdp-selector__head">
                <span className="pdp-selector__label">
                  Kích cỡ: <strong>{selectedSize}</strong>
                </span>
                <button
                  type="button"
                  className="size-guide-btn"
                  onClick={() => setSizeGuideOpen(true)}
                >
                  <Ruler size={14} aria-hidden="true" />
                  Hướng dẫn chọn size
                </button>
              </div>

              <div className="pdp-sizes">
                {allSizes.map((sz) => {
                  const existsForColor = validSizesForColor.has(sz);
                  return (
                    <button
                      key={sz}
                      type="button"
                      disabled={!existsForColor}
                      className={`pdp-size-btn ${
                        selectedSize === sz ? 'pdp-size-btn--active' : ''
                      }`}
                      onClick={() => setSelectedSize(sz)}
                      title={
                        existsForColor
                          ? `Chọn size ${sz}`
                          : `Size ${sz} không có cho màu ${selectedColor}`
                      }
                    >
                      {sz}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Live Stock Indicator */}
          <div>
            {availableQty > 5 ? (
              <div className="stock-pill stock-pill--in" role="status">
                <span className="stock-pill__dot" />
                <span>Còn {availableQty} sản phẩm</span>
              </div>
            ) : availableQty > 0 ? (
              <div className="stock-pill stock-pill--low" role="status">
                <span className="stock-pill__dot" />
                <span>Sắp hết: còn {availableQty}</span>
              </div>
            ) : (
              <div className="stock-pill stock-pill--out" role="status">
                <span className="stock-pill__dot" />
                <span>Hết hàng</span>
              </div>
            )}
          </div>

          {/* Quantity + CTA */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
            <div className="qty-stepper" aria-label="Số lượng">
              <button
                type="button"
                className="qty-stepper__btn"
                disabled={quantity <= 1 || availableQty <= 0}
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                aria-label="Giảm số lượng"
              >
                <Minus size={15} />
              </button>
              <span className="qty-stepper__val">{availableQty > 0 ? quantity : 0}</span>
              <button
                type="button"
                className="qty-stepper__btn"
                disabled={availableQty <= 0 || quantity >= Math.min(99, availableQty)}
                onClick={() => setQuantity((q) => Math.min(99, availableQty, q + 1))}
                aria-label="Tăng số lượng"
              >
                <Plus size={15} />
              </button>
            </div>
            {availableQty > 0 && (
              <span className="text-muted" style={{ fontSize: '0.8rem' }}>
                Tối đa {availableQty} sản phẩm khả dụng
              </span>
            )}
          </div>

          <div className="pdp-actions">
            <button
              type="button"
              className="btn btn--outline btn--lg btn--editorial"
              style={{ flex: 1 }}
              disabled={availableQty <= 0 || submitting}
              onClick={() => handleAdd(false)}
            >
              <ShoppingBag size={17} aria-hidden="true" />
              Thêm vào giỏ hàng
            </button>
            <button
              type="button"
              className="btn btn--primary btn--lg btn--editorial"
              style={{ flex: 1 }}
              disabled={availableQty <= 0 || submitting}
              onClick={() => handleAdd(true)}
            >
              Mua ngay
            </button>
          </div>

          {/* Service Guarantees */}
          <div className="pdp-guarantees">
            <div className="pdp-guarantee">
              <Truck size={18} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>
                <strong>Miễn phí vận chuyển</strong> cho đơn hàng từ 500.000₫ (đơn dưới 500.000₫ phí
                đồng giá 30.000₫).
              </span>
            </div>
            <div className="pdp-guarantee">
              <RefreshCw size={18} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>
                <strong>Đổi trả trong 14 ngày</strong> kể từ ngày nhận hàng với sản phẩm còn nguyên
                nhãn mác.
              </span>
            </div>
            <div className="pdp-guarantee">
              <ShieldCheck size={18} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>
                <strong>Thanh toán linh hoạt</strong> khi nhận hàng (COD) hoặc trực tuyến qua cổng
                VNPay.
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Size Guide Modal */}
      <Modal
        open={sizeGuideOpen}
        onClose={() => setSizeGuideOpen(false)}
        title="Bảng quy đổi kích cỡ ATELIER"
        subtitle="Số đo tiêu chuẩn theo phom dáng Á — Âu hiện đại (đơn vị: cm)"
        size="md"
      >
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Size</th>
                <th>Chiều cao (cm)</th>
                <th>Cân nặng (kg)</th>
                <th>Vòng ngực</th>
                <th>Vòng eo</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>S</strong></td>
                <td>155 – 165</td>
                <td>46 – 54</td>
                <td>84 – 88</td>
                <td>66 – 70</td>
              </tr>
              <tr>
                <td><strong>M</strong></td>
                <td>163 – 172</td>
                <td>55 – 64</td>
                <td>89 – 94</td>
                <td>71 – 76</td>
              </tr>
              <tr>
                <td><strong>L</strong></td>
                <td>170 – 178</td>
                <td>65 – 74</td>
                <td>95 – 100</td>
                <td>77 – 82</td>
              </tr>
              <tr>
                <td><strong>XL</strong></td>
                <td>175 – 184</td>
                <td>75 – 85</td>
                <td>101 – 106</td>
                <td>83 – 89</td>
              </tr>
              <tr>
                <td><strong>OS</strong></td>
                <td colSpan={4}>One Size — Phom dáng tự do / Phụ kiện dùng chung</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="field__hint" style={{ marginTop: '0.85rem' }}>
          Gợi ý: Nếu số đo của bạn nằm giữa hai size, hãy chọn size lớn hơn để có độ rủ thoải mái
          đúng tinh thần tối giản của ATELIER.
        </p>
      </Modal>
    </div>
  );
}
