import { RefreshCw } from 'lucide-react';
import {
  COLOR_PRESETS,
  SIZE_ORDER,
  resolveColorHex,
} from '../../utils/format.js';

const PRICE_PRESETS = [
  { label: 'Dưới 500.000₫', min: '', max: '500000' },
  { label: '500.000₫ – 1.000.000₫', min: '500000', max: '1000000' },
  { label: 'Trên 1.000.000₫', min: '1000000', max: '' },
];

export default function FilterPanel({
  filters,
  categories,
  facets,
  searchInput,
  setSearchInput,
  minPriceInput,
  setMinPriceInput,
  maxPriceInput,
  setMaxPriceInput,
  onApplySearchPrice,
  onUpdateFilter,
  onClearAll,
  hasActiveFilters,
}) {
  const sizes = facets.sizes?.length ? facets.sizes : SIZE_ORDER;
  const colors = facets.colors?.length ? facets.colors : COLOR_PRESETS;

  return (
    <>
      <form onSubmit={onApplySearchPrice} className="field">
        <label className="field__label">Từ khóa tìm kiếm</label>
        <div style={{ display: 'flex', gap: '0.4rem' }}>
          <input
            type="search"
            className="input"
            placeholder="Áo khoác, len, sơ mi..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
          <button type="submit" className="btn btn--primary btn--sm">
            Lọc
          </button>
        </div>
      </form>

      <div>
        <div className="filter-group__title">
          <span>Danh mục</span>
          {filters.category && (
            <button
              type="button"
              className="text-muted"
              style={{ fontSize: '0.72rem', textTransform: 'none' }}
              onClick={() => onUpdateFilter({ category: '' })}
            >
              Tất cả
            </button>
          )}
        </div>
        <div className="filter-list">
          <button
            type="button"
            className={`filter-option ${!filters.category ? 'filter-option--active' : ''}`}
            onClick={() => onUpdateFilter({ category: '' })}
          >
            <span>Tất cả sản phẩm</span>
          </button>
          {categories.map((cat) => (
            <button
              key={cat._id || cat.name}
              type="button"
              className={`filter-option ${
                filters.category === cat.name ? 'filter-option--active' : ''
              }`}
              onClick={() =>
                onUpdateFilter({ category: filters.category === cat.name ? '' : cat.name })
              }
            >
              <span>{cat.name}</span>
              {typeof cat.productCount === 'number' && (
                <span style={{ fontSize: '0.75rem', opacity: 0.75 }}>{cat.productCount}</span>
              )}
            </button>
          ))}
        </div>
      </div>

      <div>
        <div className="filter-group__title">
          <span>Kích cỡ</span>
          {filters.size && (
            <button
              type="button"
              className="text-muted"
              style={{ fontSize: '0.72rem', textTransform: 'none' }}
              onClick={() => onUpdateFilter({ size: '' })}
            >
              Bỏ chọn
            </button>
          )}
        </div>
        <div className="size-chips">
          {sizes.map((sz) => (
            <button
              key={sz}
              type="button"
              className={`size-chip ${filters.size === sz ? 'size-chip--active' : ''}`}
              onClick={() => onUpdateFilter({ size: filters.size === sz ? '' : sz })}
            >
              {sz}
            </button>
          ))}
        </div>
      </div>

      <div>
        <div className="filter-group__title">
          <span>Màu sắc</span>
          {filters.color && (
            <button
              type="button"
              className="text-muted"
              style={{ fontSize: '0.72rem', textTransform: 'none' }}
              onClick={() => onUpdateFilter({ color: '' })}
            >
              Bỏ chọn
            </button>
          )}
        </div>
        <div className="color-filter-grid">
          {colors.map((c) => {
            const name = typeof c === 'string' ? c : c.name;
            const hex = resolveColorHex(name, c.hex);
            const active = filters.color === name;
            return (
              <button
                key={name}
                type="button"
                className={`color-pill ${active ? 'color-pill--active' : ''}`}
                onClick={() => onUpdateFilter({ color: active ? '' : name })}
              >
                <span
                  className="color-swatch color-swatch--sm"
                  style={{ backgroundColor: hex }}
                  aria-hidden="true"
                />
                <span>{name}</span>
              </button>
            );
          })}
        </div>
      </div>

      <form onSubmit={onApplySearchPrice}>
        <div className="filter-group__title">
          <span>Khoảng giá (VND)</span>
        </div>
        <div className="price-inputs">
          <input
            type="number"
            min="0"
            step="50000"
            className="input"
            placeholder="Từ"
            aria-label="Giá tối thiểu"
            value={minPriceInput}
            onChange={(e) => setMinPriceInput(e.target.value)}
          />
          <input
            type="number"
            min="0"
            step="50000"
            className="input"
            placeholder="Đến"
            aria-label="Giá tối đa"
            value={maxPriceInput}
            onChange={(e) => setMaxPriceInput(e.target.value)}
          />
        </div>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '0.35rem',
            marginTop: '0.6rem',
          }}
        >
          {PRICE_PRESETS.map((preset) => {
            const isSelected =
              filters.minPrice === preset.min && filters.maxPrice === preset.max;
            return (
              <button
                key={preset.label}
                type="button"
                className={`filter-option ${isSelected ? 'filter-option--active' : ''}`}
                onClick={() =>
                  onUpdateFilter(
                    isSelected
                      ? { minPrice: '', maxPrice: '' }
                      : { minPrice: preset.min, maxPrice: preset.max },
                  )
                }
              >
                <span>{preset.label}</span>
              </button>
            );
          })}
        </div>
        <button
          type="submit"
          className="btn btn--outline btn--sm btn--block"
          style={{ marginTop: '0.75rem' }}
        >
          Áp dụng khoảng giá
        </button>
      </form>

      {hasActiveFilters && (
        <button
          type="button"
          className="btn btn--ghost btn--sm btn--block"
          onClick={onClearAll}
        >
          <RefreshCw size={14} aria-hidden="true" />
          Xóa toàn bộ bộ lọc
        </button>
      )}
    </>
  );
}
