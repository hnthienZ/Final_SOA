import { createContext, useCallback, useContext, useRef, useState } from 'react';
import Modal from '../components/ui/Modal.jsx';

const ConfirmContext = createContext(null);

/**
 * Promise-based confirm dialog.
 *   const ok = await confirm({ title, message, confirmText, danger });
 *   const { confirmed, value } = await confirm({ ..., input: { label, required } });
 * When `input` is given the resolved value is `{ confirmed, value }`, otherwise a boolean.
 */
export function ConfirmProvider({ children }) {
  const [options, setOptions] = useState(null);
  const [inputValue, setInputValue] = useState('');
  const [inputError, setInputError] = useState('');
  const resolverRef = useRef(null);

  const confirm = useCallback((opts) => {
    setOptions(opts);
    setInputValue(opts.input?.defaultValue || '');
    setInputError('');
    return new Promise((resolve) => {
      resolverRef.current = resolve;
    });
  }, []);

  const close = (confirmed) => {
    if (confirmed && options?.input?.required && !inputValue.trim()) {
      setInputError(options.input.requiredMessage || 'Vui lòng nhập nội dung.');
      return;
    }
    const resolve = resolverRef.current;
    const withInput = Boolean(options?.input);
    setOptions(null);
    resolverRef.current = null;
    if (resolve) resolve(withInput ? { confirmed, value: inputValue.trim() } : confirmed);
  };

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <Modal
        open={Boolean(options)}
        onClose={() => close(false)}
        title={options?.title || 'Xác nhận'}
        size="sm"
        footer={
          <>
            <button type="button" className="btn btn--ghost" onClick={() => close(false)}>
              {options?.cancelText || 'Hủy bỏ'}
            </button>
            <button
              type="button"
              className={`btn ${options?.danger ? 'btn--danger' : 'btn--primary'}`}
              onClick={() => close(true)}
            >
              {options?.confirmText || 'Xác nhận'}
            </button>
          </>
        }
      >
        {options?.message && <p className="confirm__message">{options.message}</p>}
        {options?.input && (
          <div className="field">
            <label className="field__label" htmlFor="confirm-input">
              {options.input.label}
            </label>
            <textarea
              id="confirm-input"
              className={`input ${inputError ? 'input--invalid' : ''}`}
              rows={3}
              value={inputValue}
              placeholder={options.input.placeholder}
              onChange={(event) => {
                setInputValue(event.target.value);
                setInputError('');
              }}
              aria-invalid={Boolean(inputError)}
              aria-describedby={inputError ? 'confirm-input-error' : undefined}
            />
            {inputError && (
              <p className="field__error" id="confirm-input-error">
                {inputError}
              </p>
            )}
          </div>
        )}
      </Modal>
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  const context = useContext(ConfirmContext);
  if (!context) throw new Error('useConfirm must be used within ConfirmProvider');
  return context;
}
