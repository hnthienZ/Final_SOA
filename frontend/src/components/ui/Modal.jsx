import { useEffect, useId } from 'react';
import { X } from 'lucide-react';

export default function Modal({
  open,
  onClose,
  title,
  subtitle,
  size = 'md',
  variant = 'modal',
  footer,
  children,
}) {
  const titleId = useId();

  useEffect(() => {
    if (!open) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKey = (event) => {
      if (event.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  const isDrawer = variant === 'drawer' || variant === 'drawer-left';
  const panelClass =
    variant === 'drawer'
      ? 'modal-panel modal-panel--drawer'
      : variant === 'drawer-left'
        ? 'modal-panel modal-panel--drawer-left'
        : `modal-panel modal-panel--${size}`;

  return (
    <div
      className={`modal-backdrop ${isDrawer ? 'modal-backdrop--drawer' : ''}`}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose?.();
      }}
      role="presentation"
    >
      <div
        className={panelClass}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
      >
        {(title || onClose) && (
          <div className="modal__header">
            <div>
              {title && (
                <h2 className="modal__title" id={titleId}>
                  {title}
                </h2>
              )}
              {subtitle && <p className="modal__subtitle">{subtitle}</p>}
            </div>
            {onClose && (
              <button
                type="button"
                className="icon-btn"
                onClick={onClose}
                aria-label="Đóng cửa sổ"
              >
                <X size={18} aria-hidden="true" />
              </button>
            )}
          </div>
        )}
        <div className="modal__body">{children}</div>
        {footer && <div className="modal__footer">{footer}</div>}
      </div>
    </div>
  );
}
