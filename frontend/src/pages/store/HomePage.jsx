import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Truck,
  X,
} from 'lucide-react';
import { catalogApi } from '../../api/services.js';
import FilterPanel from '../../components/store/FilterPanel.jsx';
import ProductCard from '../../components/store/ProductCard.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import Modal from '../../components/ui/Modal.jsx';
import Pagination from '../../components/ui/Pagination.jsx';
import Spinner from '../../components/ui/Spinner.jsx';
import {
  COLOR_PRESETS,
  FALLBACK_IMAGE,
  SIZE_ORDER,
  formatMoney,
  productImage,
  sortSizes,
} from '../../utils/format.js';

const SORT_OPTIONS = [
  { value: 'newest', label: 'Mới nhất' },
  { value: 'price_asc', label: 'Giá: Thấp đến Cao' },
  { value: 'price_desc', label: 'Giá: Cao đến Thấp' },
  { value: 'name', label: 'Tên: A → Z' },
];

export default function HomePage() {
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const catalogRef = useRef(null);
  const isHomeRoute = location.pathname === '/';

  const filters = useMemo(
    () => ({
      search: searchParams.get('search') || '',
      category: searchParams.get('category') || '',
      size: searchParams.get('size') || '',
      color: searchParams.get('color') || '',
      minPrice: searchParams.get('minPrice') || '',
      maxPrice: searchParams.get('maxPrice') || '',
      sort: searchParams.get('sort') || 'newest',
      page: Math.max(1, Number(searchParams.get('page')) || 1),
    }),
    [searchParams],
  );

  const [categories, setCategories] = useState([]);
  const [facets, setFacets] = useState({ sizes: SIZE_ORDER, colors: COLOR_PRESETS });
  const [catalog, setCatalog] = useState({ items: [], total: 0, page: 1, pages: 1 });
  const [featuredItems, setFeaturedItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);

  const [searchInput, setSearchInput] = useState(filters.search);
  const [minPriceInput, setMinPriceInput] = useState(filters.minPrice);
  const [maxPriceInput, setMaxPriceInput] = useState(filters.maxPrice);

  useEffect(() => {
    setSearchInput(filters.search);
    setMinPriceInput(filters.minPrice);
    setMaxPriceInput(filters.maxPrice);
  }, [filters.search, filters.minPrice, filters.maxPrice]);

  useEffect(() => {
    catalogApi
      .categories()
      .then((list) => setCategories(Array.isArray(list) ? list : []))
      .catch(() => {});

    catalogApi
      .facets()
      .then((data) => {
        if (!data) return;
        setFacets({
          sizes: data.sizes?.length ? sortSizes(data.sizes) : SIZE_ORDER,
          colors: data.colors?.length ? data.colors : COLOR_PRESETS,
        });
      })
      .catch(() => {});
  }, []);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await catalogApi.products({
        search: filters.search,
        category: filters.category,
        size: filters.size,
        color: filters.color,
        minPrice: filters.minPrice,
        maxPrice: filters.maxPrice,
        sort: filters.sort,
        page: filters.page,
        limit: 12,
      });

      const items = Array.isArray(data) ? data : data?.items || [];
      setCatalog({
        items,
        total: Array.isArray(data) ? items.length : data?.total ?? items.length,
        page: Array.isArray(data) ? 1 : data?.page ?? filters.page,
        pages: Array.isArray(data) ? 1 : data?.pages ?? 1,
      });
      if (!featuredItems.length && items.length) setFeaturedItems(items.slice(0, 2));
    } catch (err) {
      setError(err.message || 'Không thể tải danh mục sản phẩm.');
    } finally {
      setLoading(false);
    }
  }, [filters, featuredItems.length]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  const updateFilter = (patch) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(patch).forEach(([key, value]) => {
      if (value === undefined || value === null || value === '') next.delete(key);
      else next.set(key, String(value));
    });
    if (!('page' in patch)) next.delete('page');
    setSearchParams(next);
  };

  const clearAllFilters = () => setSearchParams({});

  const hasActiveFilters = Boolean(
    filters.search ||
      filters.category ||
      filters.size ||
      filters.color ||
      filters.minPrice ||
      filters.maxPrice,
  );

  const handleApplySearchPrice = (event) => {
    event?.preventDefault();
    updateFilter({
      search: searchInput.trim(),
      minPrice: minPriceInput.trim(),
      maxPrice: maxPriceInput.trim(),
    });
  };

  const scrollToCatalog = () => catalogRef.current?.scrollIntoView({ behavior: 'smooth' });

  const heroImg1 = productImage(featuredItems[0]) || FALLBACK_IMAGE;
  const heroImg2 = productImage(featuredItems[1]) || heroImg1;

  const filterPanelProps = {
    filters,
    categories,
    facets,
    searchInput,
    setSearchInput,
    minPriceInput,
    setMinPriceInput,
    maxPriceInput,
    setMaxPriceInput,
    onApplySearchPrice: handleApplySearchPrice,
    onUpdateFilter: updateFilter,
    onClearAll: clearAllFilters,
    hasActiveFilters,
  };

  return (
    <div>
      {isHomeRoute && !hasActiveFilters && (
        <>
          <section className="hero">
            <div className="container hero__grid">
              <div>
                <span className="hero__eyebrow">Bộ sưu tập Thu — Đông · Essential Silhouettes</span>
                <h1 className="hero__title">Vẻ đẹp tĩnh lặng từ đường cắt tối giản.</h1>
                <p className="hero__desc">
                  Mỗi thiết kế tại ATELIER được chế tác từ sợi bông hữu cơ, len merino và linen tự
                  nhiên — tôn vinh phom dáng thanh lịch, bền bỉ qua nhiều mùa mặc.
                </p>
                <div className="hero__actions">
                  <button
                    type="button"
                    className="btn btn--primary btn--lg btn--editorial"
                    onClick={scrollToCatalog}
                  >
                    Khám phá bộ sưu tập
                    <ArrowRight size={16} aria-hidden="true" />
                  </button>
                  <Link to="/shop?sort=newest" className="btn btn--outline btn--lg btn--editorial">
                    Thiết kế mới nhất
                  </Link>
                </div>

                <div className="hero__metrics">
                  <div>
                    <div className="hero__metric-val">100%</div>
                    <div className="hero__metric-label">Chất liệu tuyển chọn</div>
                  </div>
                  <div>
                    <div className="hero__metric-val">14 ngày</div>
                    <div className="hero__metric-label">Đổi size miễn phí</div>
                  </div>
                  <div>
                    <div className="hero__metric-val">500K+</div>
                    <div className="hero__metric-label">Miễn phí giao hàng</div>
                  </div>
                </div>
              </div>

              <div className="hero__visual" aria-hidden="true">
                <div className="hero__card-img hero__card-img--tall">
                  <img
                    src={heroImg1}
                    alt=""
                    onError={(e) => {
                      e.currentTarget.src = FALLBACK_IMAGE;
                    }}
                  />
                </div>
                <div className="hero__card-img hero__card-img--short">
                  <img
                    src={heroImg2}
                    alt=""
                    onError={(e) => {
                      e.currentTarget.src = FALLBACK_IMAGE;
                    }}
                  />
                </div>
              </div>
            </div>
          </section>

          <section className="pillars-strip" aria-label="Cam kết dịch vụ">
            <div className="container pillars-strip__grid">
              <div className="pillar-item">
                <div className="pillar-item__icon">
                  <Truck size={18} aria-hidden="true" />
                </div>
                <div>
                  <div className="pillar-item__title">Giao hàng toàn quốc</div>
                  <div className="pillar-item__sub">Miễn phí cho đơn từ 500.000₫</div>
                </div>
              </div>
              <div className="pillar-item">
                <div className="pillar-item__icon">
                  <Sparkles size={18} aria-hidden="true" />
                </div>
                <div>
                  <div className="pillar-item__title">Tồn kho thời gian thực</div>
                  <div className="pillar-item__sub">Đồng bộ Redis &amp; giữ chỗ tức thì</div>
                </div>
              </div>
              <div className="pillar-item">
                <div className="pillar-item__icon">
                  <ShieldCheck size={18} aria-hidden="true" />
                </div>
                <div>
                  <div className="pillar-item__title">Thanh toán VNPay &amp; COD</div>
                  <div className="pillar-item__sub">Xác thực chữ ký số HMAC-SHA512</div>
                </div>
              </div>
              <div className="pillar-item">
                <div className="pillar-item__icon">
                  <RefreshCw size={18} aria-hidden="true" />
                </div>
                <div>
                  <div className="pillar-item__title">Đổi trả linh hoạt</div>
                  <div className="pillar-item__sub">Hỗ trợ đổi size trong 14 ngày</div>
                </div>
              </div>
            </div>
          </section>

          {categories.length > 0 && (
            <section className="collection-strip">
              <div className="container">
                <div className="section-head">
                  <div>
                    <div className="section-head__eyebrow">Danh mục tuyển chọn</div>
                    <h2 className="section-head__title">Tủ đồ thiết yếu ATELIER</h2>
                  </div>
                </div>
                <div className="category-pills">
                  <button
                    type="button"
                    className={`category-pill ${!filters.category ? 'category-pill--active' : ''}`}
                    onClick={() => updateFilter({ category: '' })}
                  >
                    Tất cả
                  </button>
                  {categories.map((cat) => (
                    <button
                      key={cat._id || cat.name}
                      type="button"
                      className={`category-pill ${
                        filters.category === cat.name ? 'category-pill--active' : ''
                      }`}
                      onClick={() => {
                        updateFilter({ category: cat.name });
                        scrollToCatalog();
                      }}
                    >
                      <span>{cat.name}</span>
                      {typeof cat.productCount === 'number' && (
                        <span className="category-pill__count">({cat.productCount})</span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            </section>
          )}
        </>
      )}

      <section className="catalog-section" ref={catalogRef}>
        <div className="container">
          {(!isHomeRoute || hasActiveFilters) && (
            <div className="page-header" style={{ marginBottom: '1.25rem' }}>
              <h1 className="page-header__title">
                {filters.category ? filters.category : 'Cửa hàng trực tuyến'}
              </h1>
              <p className="page-header__sub">
                Khám phá các thiết kế thời trang tối giản với phom dáng chuẩn mực.
              </p>
            </div>
          )}

          <div className="catalog-toolbar">
            <div className="catalog-toolbar__meta">
              Hiển thị <strong>{catalog.items.length}</strong> / <strong>{catalog.total}</strong> sản
              phẩm
            </div>

            <div className="catalog-toolbar__controls">
              <button
                type="button"
                className="btn btn--outline btn--sm mobile-filter-btn"
                onClick={() => setMobileFilterOpen(true)}
              >
                <SlidersHorizontal size={15} aria-hidden="true" />
                Bộ lọc
              </button>

              <label htmlFor="sort-select" className="text-muted" style={{ fontSize: '0.82rem' }}>
                Sắp xếp:
              </label>
              <select
                id="sort-select"
                className="select"
                style={{ width: 'auto', minHeight: 38, paddingBlock: '0.35rem' }}
                value={filters.sort}
                onChange={(e) => updateFilter({ sort: e.target.value })}
              >
                {SORT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {hasActiveFilters && (
            <div className="active-filters" aria-label="Bộ lọc đang áp dụng">
              {filters.search && (
                <span className="filter-tag">
                  Từ khóa: “{filters.search}”
                  <button type="button" onClick={() => updateFilter({ search: '' })}>
                    <X size={13} />
                  </button>
                </span>
              )}
              {filters.category && (
                <span className="filter-tag">
                  Danh mục: {filters.category}
                  <button type="button" onClick={() => updateFilter({ category: '' })}>
                    <X size={13} />
                  </button>
                </span>
              )}
              {filters.size && (
                <span className="filter-tag">
                  Size: {filters.size}
                  <button type="button" onClick={() => updateFilter({ size: '' })}>
                    <X size={13} />
                  </button>
                </span>
              )}
              {filters.color && (
                <span className="filter-tag">
                  Màu: {filters.color}
                  <button type="button" onClick={() => updateFilter({ color: '' })}>
                    <X size={13} />
                  </button>
                </span>
              )}
              {(filters.minPrice || filters.maxPrice) && (
                <span className="filter-tag">
                  Giá: {filters.minPrice ? formatMoney(filters.minPrice) : '0₫'} –{' '}
                  {filters.maxPrice ? formatMoney(filters.maxPrice) : '∞'}
                  <button
                    type="button"
                    onClick={() => updateFilter({ minPrice: '', maxPrice: '' })}
                  >
                    <X size={13} />
                  </button>
                </span>
              )}
              <button type="button" className="btn btn--ghost btn--sm" onClick={clearAllFilters}>
                Xóa tất cả
              </button>
            </div>
          )}

          <div className="catalog-layout">
            <aside className="filter-sidebar filter-sidebar--desktop" aria-label="Bộ lọc sản phẩm">
              <FilterPanel {...filterPanelProps} />
            </aside>

            <div>
              {loading ? (
                <Spinner label="Đang tải bộ sưu tập..." />
              ) : error ? (
                <EmptyState
                  title="Không thể tải danh sách sản phẩm"
                  description={error}
                  action={
                    <button type="button" className="btn btn--primary" onClick={loadProducts}>
                      Thử lại
                    </button>
                  }
                />
              ) : catalog.items.length === 0 ? (
                <EmptyState
                  title="Không tìm thấy sản phẩm phù hợp"
                  description="Hãy thử điều chỉnh từ khóa, màu sắc, kích cỡ hoặc khoảng giá để xem thêm thiết kế khác."
                  action={
                    <button type="button" className="btn btn--primary" onClick={clearAllFilters}>
                      Xem tất cả sản phẩm
                    </button>
                  }
                />
              ) : (
                <>
                  <div className="product-grid">
                    {catalog.items.map((product) => (
                      <ProductCard key={product._id || product.id} product={product} />
                    ))}
                  </div>
                  <Pagination
                    page={catalog.page}
                    pages={catalog.pages}
                    total={catalog.total}
                    onChange={(nextPage) => {
                      updateFilter({ page: nextPage });
                      scrollToCatalog();
                    }}
                  />
                </>
              )}
            </div>
          </div>
        </div>
      </section>

      <Modal
        open={mobileFilterOpen}
        onClose={() => setMobileFilterOpen(false)}
        title="Bộ lọc sản phẩm"
        variant="drawer"
        footer={
          <button
            type="button"
            className="btn btn--primary btn--block"
            onClick={() => setMobileFilterOpen(false)}
          >
            Xem {catalog.total} sản phẩm
          </button>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.35rem' }}>
          <FilterPanel {...filterPanelProps} />
        </div>
      </Modal>
    </div>
  );
}
