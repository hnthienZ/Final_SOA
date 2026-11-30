import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { adminApi } from '../../api/services.js';
import Modal from '../../components/ui/Modal.jsx';
import { useToast } from '../../context/ToastContext.jsx';

export default function WarehouseVoucherModal({
  open,
  mode = 'receipt', // 'receipt' | 'issue'
  onClose,
  products,
  stockMap,
  initialRow,
  onCompleted,
}) {
  const toast = useToast();
  const isReceipt = mode === 'receipt';

  const makeDefaultLine = (seedProduct) => {
    const prod = seedProduct || products[0];
    const prodId = prod ? prod._id || prod.id : '';
    const firstVar = prod?.variants?.[0] || { size: 'M', color: 'Đen' };
    return {
      productId: prodId,
      size: firstVar.size || 'M',
      color: firstVar.color || 'Đen',
      quantity: 10,
    };
  };

  const [lines, setLines] = useState([]);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (initialRow) {
      setLines([
        {
          productId: initialRow.productId,
          size: initialRow.size,
          color: initialRow.color,
          quantity: isReceipt ? 20 : 1,
        },
      ]);
    } else {
      setLines([makeDefaultLine()]);
    }
    setNote('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialRow, isReceipt, products]);

  const updateLine = (index, patch) => {
    setLines((prev) =>
      prev.map((line, i) => {
        if (i !== index) return line;
        const next = { ...line, ...patch };
        if ('productId' in patch) {
          const prod = products.find((p) => String(p._id || p.id) === String(patch.productId));
          const v = prod?.variants?.[0];
          if (v) {
            next.size = v.size;
            next.color = v.color;
          }
        }
        return next;
      }),
    );
  };

  const handleAddLine = () => {
    setLines((prev) => [...prev, makeDefaultLine()]);
  };

  const handleRemoveLine = (index) => {
    setLines((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const validItems = lines
      .map((l) => ({
        productId: String(l.productId || '').trim(),
        size: String(l.size || '').trim(),
        color: String(l.color || '').trim(),
        quantity: Math.floor(Number(l.quantity) || 0),
      }))
      .filter((l) => l.productId && l.size && l.color && l.quantity > 0);

    if (!validItems.length) {
      toast.error('Vui lòng chọn ít nhất 1 dòng sản phẩm và số lượng hợp lệ (> 0).');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        items: validItems,
        ...(note.trim() ? { note: note.trim() } : {}),
      };
      if (isReceipt) {
        const res = await adminApi.receive(payload);
        toast.success(`Đã lập phiếu nhập kho thành công (${res?.received ?? validItems.length} dòng SKU)!`);
      } else {
        const res = await adminApi.issue(payload);
        toast.success(`Đã lập phiếu xuất kho thành công (${res?.issued ?? validItems.length} dòng SKU)!`);
      }
      onCompleted?.();
      onClose();
    } catch (err) {
      toast.error(err.message || 'Không thể thực hiện nghiệp vụ kho.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isReceipt ? 'Lập phiếu nhập kho (Receipt)' : 'Lập phiếu xuất kho (Issue)'}
      subtitle={
        isReceipt
          ? 'Tăng tồn kho thực tế và ghi nhận bút toán biến động RECEIPT'
          : 'Xuất kho nội bộ / hủy mẫu (không vượt quá số lượng khả dụng)'
      }
      size="lg"
      footer={
        <>
          <button type="button" className="btn btn--ghost" onClick={onClose}>
            Hủy bỏ
          </button>
          <button
            type="submit"
            form="warehouse-voucher-form"
            className={`btn ${isReceipt ? 'btn--success' : 'btn--danger'}`}
            disabled={submitting}
          >
            {submitting
              ? 'Đang xử lý...'
              : isReceipt
                ? 'Xác nhận nhập kho'
                : 'Xác nhận xuất kho'}
          </button>
        </>
      }
    >
      <form id="warehouse-voucher-form" className="form-stack" onSubmit={handleSubmit}>
        <div className="voucher-lines">
          {lines.map((line, idx) => {
            const prod = products.find((p) => String(p._id || p.id) === String(line.productId));
            const variants = prod?.variants || [];
            const avail =
              stockMap.get(`${line.productId}|${line.size}|${line.color}`)?.available ?? 0;

            return (
              <div key={idx} className="voucher-line">
                <select
                  className="select"
                  value={line.productId}
                  onChange={(e) => updateLine(idx, { productId: e.target.value })}
                  aria-label="Chọn sản phẩm"
                >
                  <option value="">-- Chọn sản phẩm --</option>
                  {products.map((p) => {
                    const pid = p._id || p.id;
                    return (
                      <option key={pid} value={pid}>
                        {p.code ? `[${p.code}] ` : ''}
                        {p.name}
                      </option>
                    );
                  })}
                </select>

                {variants.length > 0 ? (
                  <select
                    className="select"
                    value={`${line.size}|${line.color}`}
                    onChange={(e) => {
                      const [sz, col] = e.target.value.split('|');
                      updateLine(idx, { size: sz, color: col });
                    }}
                    aria-label="Chọn biến thể"
                  >
                    {variants.map((v) => {
                      const vAvail =
                        stockMap.get(`${line.productId}|${v.size}|${v.color}`)?.available ?? 0;
                      return (
                        <option key={`${v.size}|${v.color}`} value={`${v.size}|${v.color}`}>
                          {v.color} · Size {v.size} (Khả dụng: {vAvail})
                        </option>
                      );
                    })}
                  </select>
                ) : (
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input
                      className="input"
                      placeholder="Size"
                      value={line.size}
                      onChange={(e) => updateLine(idx, { size: e.target.value })}
                    />
                    <input
                      className="input"
                      placeholder="Màu"
                      value={line.color}
                      onChange={(e) => updateLine(idx, { color: e.target.value })}
                    />
                  </div>
                )}

                <input
                  type="number"
                  min="1"
                  max={!isReceipt && avail > 0 ? avail : 100000}
                  className="input"
                  placeholder="SL"
                  aria-label="Số lượng"
                  value={line.quantity}
                  onChange={(e) => updateLine(idx, { quantity: e.target.value })}
                />

                <button
                  type="button"
                  className="icon-btn"
                  disabled={lines.length <= 1}
                  onClick={() => handleRemoveLine(idx)}
                  aria-label="Xóa dòng"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            );
          })}
        </div>

        <div>
          <button type="button" className="btn btn--outline btn--sm" onClick={handleAddLine}>
            <Plus size={14} />
            Thêm dòng SKU
          </button>
        </div>

        <div className="field">
          <label className="field__label" htmlFor="voucher-note">
            Ghi chú chứng từ kho
          </label>
          <input
            id="voucher-note"
            className="input"
            placeholder={
              isReceipt
                ? 'VD: Nhập lô hàng xưởng đợt 2 tháng 11...'
                : 'VD: Xuất hàng trưng bày lookbook / Hàng lỗi...'
            }
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
      </form>
    </Modal>
  );
}
