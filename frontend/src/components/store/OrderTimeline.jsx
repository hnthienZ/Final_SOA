import { Check, CheckCircle2, Clock, PackageCheck, Truck, XCircle } from 'lucide-react';
import { ORDER_FLOW, ORDER_STATUS, formatDate } from '../../utils/format.js';

const STEP_META = {
  PENDING: { label: 'Chờ xác nhận', Icon: Clock },
  CONFIRMED: { label: 'Đã xác nhận', Icon: CheckCircle2 },
  SHIPPING: { label: 'Đang giao hàng', Icon: Truck },
  COMPLETED: { label: 'Hoàn tất', Icon: PackageCheck },
};

export default function OrderTimeline({ status, cancelReason, history = [] }) {
  const currentIdx = ORDER_FLOW.indexOf(status);

  return (
    <div>
      {status === 'CANCELLED' ? (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.85rem',
            padding: '1rem 1.15rem',
            borderRadius: 'var(--radius-sm)',
            background: 'var(--color-danger-bg)',
            border: '1px solid var(--color-danger-border)',
            color: 'var(--color-danger)',
            marginBlock: '1rem',
          }}
        >
          <XCircle size={22} aria-hidden="true" />
          <div>
            <div style={{ fontWeight: 600 }}>Đơn hàng đã bị hủy</div>
            {cancelReason && (
              <div style={{ fontSize: '0.84rem', marginTop: '0.15rem' }}>Lý do: {cancelReason}</div>
            )}
          </div>
        </div>
      ) : (
        <div className="timeline-steps" role="list" aria-label="Tiến trình đơn hàng">
          {ORDER_FLOW.map((step, index) => {
            const { label, Icon } = STEP_META[step];
            const isDone = currentIdx > index || status === 'COMPLETED';
            const isCurrent = currentIdx === index && status !== 'COMPLETED';
            return (
              <div
                key={step}
                role="listitem"
                className={`timeline-step ${isDone ? 'timeline-step--done' : ''} ${
                  isCurrent ? 'timeline-step--current' : ''
                }`}
              >
                {isDone ? <Check size={18} aria-hidden="true" /> : <Icon size={18} aria-hidden="true" />}
                <span className="timeline-step__label">{label}</span>
              </div>
            );
          })}
        </div>
      )}

      {Array.isArray(history) && history.length > 0 && (
        <div style={{ marginTop: '1.25rem' }}>
          <div
            style={{
              fontSize: '0.76rem',
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
              color: 'var(--text-muted)',
              marginBottom: '0.6rem',
            }}
          >
            Nhật ký trạng thái
          </div>
          <div className="history-log">
            {history.map((entry, idx) => {
              const toLabel = ORDER_STATUS[entry.toStatus]?.label || entry.toStatus;
              return (
                <div key={`${entry.createdAt}-${idx}`} className="history-log__item">
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 600 }}>
                      {toLabel}
                      {entry.actor && (
                        <span className="text-muted" style={{ fontWeight: 400 }}>
                          {' '}
                          · {entry.actor}
                        </span>
                      )}
                    </div>
                    {entry.note && (
                      <div style={{ color: 'var(--text-secondary)', marginTop: 2 }}>{entry.note}</div>
                    )}
                  </div>
                  <span className="text-muted" style={{ fontSize: '0.78rem', whiteSpace: 'nowrap' }}>
                    {formatDate(entry.createdAt)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
