import { ChevronLeft, ChevronRight } from 'lucide-react';

export default function Pagination({ page = 1, pages = 1, total, onChange }) {
  if (!pages || pages <= 1) return null;

  const pageNumbers = [];
  const start = Math.max(1, page - 2);
  const end = Math.min(pages, page + 2);
  for (let i = start; i <= end; i += 1) pageNumbers.push(i);

  return (
    <nav className="pagination" aria-label="Phân trang">
      <span className="pagination__info">
        Trang <strong>{page}</strong> / {pages}
        {typeof total === 'number' ? ` (${total} mục)` : ''}
      </span>
      <div className="pagination__controls">
        <button
          type="button"
          className="page-btn"
          disabled={page <= 1}
          onClick={() => onChange(page - 1)}
          aria-label="Trang trước"
        >
          <ChevronLeft size={16} aria-hidden="true" />
        </button>
        {start > 1 && (
          <>
            <button type="button" className="page-btn" onClick={() => onChange(1)}>
              1
            </button>
            {start > 2 && <span className="text-muted">…</span>}
          </>
        )}
        {pageNumbers.map((num) => (
          <button
            key={num}
            type="button"
            className={`page-btn ${num === page ? 'page-btn--active' : ''}`}
            aria-current={num === page ? 'page' : undefined}
            onClick={() => onChange(num)}
          >
            {num}
          </button>
        ))}
        {end < pages && (
          <>
            {end < pages - 1 && <span className="text-muted">…</span>}
            <button type="button" className="page-btn" onClick={() => onChange(pages)}>
              {pages}
            </button>
          </>
        )}
        <button
          type="button"
          className="page-btn"
          disabled={page >= pages}
          onClick={() => onChange(page + 1)}
          aria-label="Trang tiếp theo"
        >
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}
