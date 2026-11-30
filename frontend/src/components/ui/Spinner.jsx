export default function Spinner({ label = 'Đang tải dữ liệu...' }) {
  return (
    <div className="spinner-wrap" role="status" aria-live="polite">
      <div className="spinner" aria-hidden="true" />
      {label && <span>{label}</span>}
    </div>
  );
}
