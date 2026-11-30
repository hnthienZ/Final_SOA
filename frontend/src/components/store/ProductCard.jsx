import { Link } from 'react-router-dom';
import {
  FALLBACK_IMAGE,
  formatMoney,
  productImage,
  resolveColorHex,
} from '../../utils/format.js';

export default function ProductCard({ product }) {
  const id = product._id || product.id;
  const primaryImg = productImage(product) || FALLBACK_IMAGE;
  const secondaryImg = product.images?.length > 1 ? product.images[1] : null;

  // Extract unique color swatches from variants
  const uniqueColors = [];
  const seen = new Set();
  (product.variants || []).forEach((v) => {
    if (!v.color) return;
    const key = v.color.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      uniqueColors.push({
        name: v.color,
        hex: resolveColorHex(v.color, v.colorHex),
      });
    }
  });

  return (
    <article className="product-card">
      <Link to={`/products/${id}`} className="product-card__media" aria-label={product.name}>
        <img
          src={primaryImg}
          alt={product.name}
          loading="lazy"
          className="product-card__img product-card__img--primary"
          onError={(e) => {
            e.currentTarget.src = FALLBACK_IMAGE;
          }}
        />
        {secondaryImg && (
          <img
            src={secondaryImg}
            alt=""
            aria-hidden="true"
            loading="lazy"
            className="product-card__img product-card__img--secondary"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
          />
        )}
        <div className="product-card__overlay">
          <span className="product-card__quick">Xem chi tiết</span>
        </div>
      </Link>

      {product.category && <span className="product-card__category">{product.category}</span>}
      <Link to={`/products/${id}`} className="product-card__title">
        {product.name}
      </Link>

      <div className="product-card__footer">
        <span className="product-card__price">{formatMoney(product.price)}</span>
        {uniqueColors.length > 0 && (
          <div className="product-card__colors" aria-label={`${uniqueColors.length} màu sắc`}>
            {uniqueColors.slice(0, 5).map((c) => (
              <span
                key={c.name}
                className="color-swatch color-swatch--sm"
                style={{ backgroundColor: c.hex }}
                title={c.name}
              />
            ))}
            {uniqueColors.length > 5 && (
              <span className="text-muted" style={{ fontSize: '0.72rem' }}>
                +{uniqueColors.length - 5}
              </span>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
