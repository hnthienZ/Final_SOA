import { useEffect, useState } from 'react';
import { ImagePlus, Link2, Plus, Star, Trash2, Upload, X } from 'lucide-react';
import { adminApi } from '../../api/services.js';
import { useToast } from '../../context/ToastContext.jsx';
import Modal from '../../components/ui/Modal.jsx';
import {
  COLOR_PRESETS,
  FALLBACK_IMAGE,
  SIZE_ORDER,
  resolveColorHex,
} from '../../utils/format.js';

export default function ProductFormModal({
  open,
  onClose,
  editingProduct,
  categories,
  onSaved,
}) {
  const toast = useToast();
  const isEdit = Boolean(editingProduct);

  const [form, setForm] = useState({
    code: '',
    name: '',
    category: '',
    price: '',
    material: '',
    description: '',
    active: true,
    images: [],
    variants: [],
    initialQty: '10',
  });

  // Matrix helper state
  const [pickedSizes, setPickedSizes] = useState(['S', 'M', 'L']);
  const [pickedColors, setPickedColors] = useState(['Đen', 'Trắng']);
  const [customColor, setCustomColor] = useState('');
  const [singleSize, setSingleSize] = useState('M');
  const [singleColor, setSingleColor] = useState('Đen');

  const [urlInput, setUrlInput] = useState('');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingProduct) {
      const imgs = editingProduct.images?.length
        ? editingProduct.images
        : editingProduct.image
          ? [editingProduct.image]
          : [];
      setForm({
        code: editingProduct.code || '',
        name: editingProduct.name || '',
        category: editingProduct.category || categories[0]?.name || '',
        price: String(editingProduct.price ?? ''),
        material: editingProduct.material || '',
        description: editingProduct.description || '',
        active: editingProduct.active !== false,
        images: imgs,
        variants: (editingProduct.variants || []).map((v) => ({
          size: v.size,
          color: v.color,
        })),
        initialQty: '0',
      });
    } else {
      setForm({
        code: '',
        name: '',
        category: categories[0]?.name || '',
        price: '',
        material: '100% Cotton hữu cơ',
        description: '',
        active: true,
        images: [],
        variants: [
          { size: 'S', color: 'Đen' },
          { size: 'M', color: 'Đen' },
          { size: 'L', color: 'Đen' },
        ],
        initialQty: '15',
      });
    }
    setUrlInput('');
  }, [open, editingProduct, categories]);

  const toggleMatrixSize = (sz) => {
    setPickedSizes((prev) =>
      prev.includes(sz) ? prev.filter((x) => x !== sz) : [...prev, sz],
    );
  };

  const toggleMatrixColor = (colorName) => {
    setPickedColors((prev) =>
      prev.includes(colorName) ? prev.filter((x) => x !== colorName) : [...prev, colorName],
    );
  };

  const handleAddCustomColor = () => {
    const c = customColor.trim();
    if (!c) return;
    if (!pickedColors.includes(c)) setPickedColors((prev) => [...prev, c]);
    setSingleColor(c);
    setCustomColor('');
  };

  const handleGenerateMatrix = () => {
    if (!pickedSizes.length || !pickedColors.length) {
      toast.info('Hãy chọn ít nhất 1 Size và 1 Màu để tạo tổ hợp.');
      return;
    }
    setForm((prev) => {
      const existing = new Set(prev.variants.map((v) => `${v.size}|${v.color}`));
      const next = [...prev.variants];
      pickedSizes.forEach((size) => {
        pickedColors.forEach((color) => {
          const key = `${size}|${color}`;
          if (!existing.has(key)) {
            existing.add(key);
            next.push({ size, color });
          }
        });
      });
      return { ...prev, variants: next };
    });
  };

  const handleAddSingleVariant = () => {
    const color = singleColor.trim();
    if (!singleSize || !color) return;
    setForm((prev) => {
      if (prev.variants.some((v) => v.size === singleSize && v.color === color)) {
        toast.info(`Phiên bản ${color} · Size ${singleSize} đã tồn tại.`);
        return prev;
      }
      return { ...prev, variants: [...prev.variants, { size: singleSize, color }] };
    });
  };

  const handleRemoveVariant = (idx) => {
    setForm((prev) => ({
      ...prev,
      variants: prev.variants.filter((_, i) => i !== idx),
    }));
  };

  const handleFileUpload = async (event) => {
    const files = Array.from(event.target.files || []);
    if (!files.length) return;

    setUploading(true);
    try {
      for (const file of files) {
        const res = await adminApi.upload(file);
        if (res?.url) {
          setForm((prev) => ({ ...prev, images: [...prev.images, res.url] }));
        }
      }
      toast.success(`Đã tải lên ${files.length} hình ảnh.`);
    } catch (err) {
      toast.error(err.message || 'Tải ảnh thất bại (tối đa 5MB/ảnh).');
    } finally {
      setUploading(false);
      event.target.value = '';
    }
  };

  const handleAddImageUrl = () => {
    const u = urlInput.trim();
    if (!u) return;
    setForm((prev) => ({ ...prev, images: [...prev.images, u] }));
    setUrlInput('');
  };

  const handleMakePrimaryImage = (idx) => {
    setForm((prev) => {
      const copy = [...prev.images];
      const [chosen] = copy.splice(idx, 1);
      return { ...prev, images: [chosen, ...copy] };
    });
  };

  const handleRemoveImage = (idx) => {
    setForm((prev) => ({
      ...prev,
      images: prev.images.filter((_, i) => i !== idx),
    }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!form.name.trim()) {
      toast.error('Vui lòng nhập tên sản phẩm.');
      return;
    }
    if (!form.category.trim()) {
      toast.error('Vui lòng chọn danh mục.');
      return;
    }
    const priceNum = Number(form.price);
    if (!Number.isFinite(priceNum) || priceNum <= 0) {
      toast.error('Giá bán phải lớn hơn 0.');
      return;
    }
    if (!form.variants.length) {
      toast.error('Sản phẩm cần ít nhất 1 biến thể (Size + Màu).');
      return;
    }

    const payload = {
      ...(form.code.trim() ? { code: form.code.trim().toUpperCase() } : {}),
      name: form.name.trim(),
      category: form.category.trim(),
      price: priceNum,
      material: form.material.trim(),
      description: form.description.trim(),
      images: form.images,
      ...(form.images[0] ? { image: form.images[0] } : {}),
      variants: form.variants.map((v) => ({ size: v.size, color: v.color })),
      active: form.active,
    };

    setSaving(true);
    try {
      if (isEdit) {
        const id = editingProduct._id || editingProduct.id;
        await adminApi.updateProduct(id, payload);
        toast.success('Đã cập nhật thông tin sản phẩm.');
      } else {
        const created = await adminApi.createProduct(payload);
        const initQty = Math.floor(Number(form.initialQty) || 0);
        const createdId = created?._id || created?.id;
        const createdVariants = created?.variants?.length ? created.variants : form.variants;

        if (createdId && initQty > 0 && createdVariants.length > 0) {
          try {
            await adminApi.receive({
              items: createdVariants.map((v) => ({
                productId: createdId,
                size: v.size,
                color: v.color,
                quantity: initQty,
              })),
              note: `Nhập kho khởi tạo cho sản phẩm ${created.name || payload.name}`,
            });
            toast.success(
              `Đã tạo sản phẩm và nhập kho khởi tạo (${initQty} đv/SKU)!`,
            );
          } catch {
            toast.success('Đã tạo sản phẩm! (Lưu ý: Bạn có thể nhập kho sau vài giây khi SKU đồng bộ).');
          }
        } else {
          toast.success('Đã tạo sản phẩm mới!');
        }
      }
      onSaved?.();
      onClose();
    } catch (err) {
      toast.error(err.message || 'Không thể lưu sản phẩm.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? `Chỉnh sửa: ${editingProduct.name}` : 'Thêm sản phẩm mới'}
      subtitle="Quản lý thông tin thiết kế, bộ ảnh và ma trận biến thể SKU"
      size="lg"
      footer={
        <>
          <button type="button" className="btn btn--ghost" onClick={onClose}>
            Hủy bỏ
          </button>
          <button
            type="submit"
            form="admin-product-form"
            className="btn btn--blue"
            disabled={saving || uploading}
          >
            {saving ? 'Đang lưu...' : isEdit ? 'Cập nhật sản phẩm' : 'Tạo sản phẩm'}
          </button>
        </>
      }
    >
      <form id="admin-product-form" className="form-stack" onSubmit={handleSubmit}>
        <div className="form-grid-3">
          <div className="field">
            <label className="field__label">Mã sản phẩm (tùy chọn)</label>
            <input
              className="input mono"
              placeholder="VD: ATL-AK01"
              value={form.code}
              onChange={(e) => setForm((s) => ({ ...s, code: e.target.value }))}
            />
          </div>

          <div className="field" style={{ gridColumn: 'span 2' }}>
            <label className="field__label">Tên sản phẩm *</label>
            <input
              className="input"
              placeholder="Áo Khoác Dạ Dáng Dài Tối Giản"
              value={form.name}
              onChange={(e) => setForm((s) => ({ ...s, name: e.target.value }))}
            />
          </div>
        </div>

        <div className="form-grid-3">
          <div className="field">
            <label className="field__label">Danh mục *</label>
            <select
              className="select"
              value={form.category}
              onChange={(e) => setForm((s) => ({ ...s, category: e.target.value }))}
            >
              <option value="">-- Chọn danh mục --</option>
              {categories.map((cat) => (
                <option key={cat._id || cat.name} value={cat.name}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label className="field__label">Giá bán (VND) *</label>
            <input
              type="number"
              min="1000"
              step="1000"
              className="input"
              placeholder="690000"
              value={form.price}
              onChange={(e) => setForm((s) => ({ ...s, price: e.target.value }))}
            />
          </div>

          <div className="field">
            <label className="field__label">Chất liệu</label>
            <input
              className="input"
              placeholder="Len Merino / Linen tự nhiên"
              value={form.material}
              onChange={(e) => setForm((s) => ({ ...s, material: e.target.value }))}
            />
          </div>
        </div>

        <div className="field">
          <label className="field__label">Mô tả sản phẩm</label>
          <textarea
            className="input"
            rows={3}
            placeholder="Mô tả phom dáng, cảm hứng thiết kế và hướng dẫn bảo quản..."
            value={form.description}
            onChange={(e) => setForm((s) => ({ ...s, description: e.target.value }))}
          />
        </div>

        {/* Multi-Image Manager */}
        <div className="variant-builder">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '0.75rem',
              marginBottom: '0.75rem',
            }}
          >
            <div>
              <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>
                Thư viện hình ảnh ({form.images.length})
              </div>
              <div className="field__hint">
                Tải file từ máy tính (≤ 5MB) hoặc dán đường dẫn URL hình ảnh. Ảnh đầu tiên là ảnh đại diện.
              </div>
            </div>

            <label className="btn btn--outline btn--sm" style={{ cursor: 'pointer' }}>
              <Upload size={14} />
              {uploading ? 'Đang tải...' : 'Tải ảnh từ máy'}
              <input
                type="file"
                accept="image/*"
                multiple
                hidden
                disabled={uploading}
                onChange={handleFileUpload}
              />
            </label>
          </div>

          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <div className="search-box" style={{ maxWidth: '100%' }}>
              <Link2 size={15} />
              <input
                className="input"
                placeholder="Dán URL hình ảnh (https://...) rồi nhấn Thêm URL"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddImageUrl();
                  }
                }}
              />
            </div>
            <button type="button" className="btn btn--outline btn--sm" onClick={handleAddImageUrl}>
              <ImagePlus size={14} />
              Thêm URL
            </button>
          </div>

          {form.images.length > 0 && (
            <div className="image-manager__grid">
              {form.images.map((url, idx) => (
                <div key={`${url}-${idx}`} className="image-tile">
                  <img
                    src={url}
                    alt={`Ảnh ${idx + 1}`}
                    onError={(e) => {
                      e.currentTarget.src = FALLBACK_IMAGE;
                    }}
                  />
                  {idx === 0 && <span className="image-tile__badge">Ảnh chính</span>}
                  <div className="image-tile__actions">
                    {idx > 0 ? (
                      <button
                        type="button"
                        className="image-tile__btn"
                        onClick={() => handleMakePrimaryImage(idx)}
                        title="Đặt làm ảnh chính"
                      >
                        <Star size={11} />
                      </button>
                    ) : (
                      <span />
                    )}
                    <button
                      type="button"
                      className="image-tile__btn"
                      style={{ color: '#dc2626' }}
                      onClick={() => handleRemoveImage(idx)}
                      title="Xóa ảnh"
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Variant Matrix Builder */}
        <div className="variant-builder">
          <div style={{ fontWeight: 600, fontSize: '0.88rem', marginBottom: '0.65rem' }}>
            Bộ tạo biến thể nhanh (Size × Màu sắc)
          </div>

          <div style={{ marginBottom: '0.75rem' }}>
            <div className="field__hint" style={{ marginBottom: 6 }}>
              1. Chọn các kích cỡ:
            </div>
            <div className="size-chips">
              {SIZE_ORDER.map((sz) => (
                <button
                  key={sz}
                  type="button"
                  className={`size-chip ${pickedSizes.includes(sz) ? 'size-chip--active' : ''}`}
                  onClick={() => toggleMatrixSize(sz)}
                >
                  {sz}
                </button>
              ))}
            </div>
          </div>

          <div style={{ marginBottom: '0.75rem' }}>
            <div className="field__hint" style={{ marginBottom: 6 }}>
              2. Chọn các màu sắc:
            </div>
            <div className="color-filter-grid">
              {COLOR_PRESETS.map((c) => {
                const active = pickedColors.includes(c.name);
                return (
                  <button
                    key={c.name}
                    type="button"
                    className={`color-pill ${active ? 'color-pill--active' : ''}`}
                    onClick={() => toggleMatrixColor(c.name)}
                  >
                    <span
                      className="color-swatch color-swatch--sm"
                      style={{ backgroundColor: c.hex }}
                    />
                    <span>{c.name}</span>
                  </button>
                );
              })}
            </div>

            <div style={{ display: 'flex', gap: '0.45rem', marginTop: '0.6rem', maxWidth: 340 }}>
              <input
                className="input"
                style={{ minHeight: 34 }}
                placeholder="Hoặc nhập tên màu mới..."
                value={customColor}
                onChange={(e) => setCustomColor(e.target.value)}
              />
              <button
                type="button"
                className="btn btn--outline btn--sm"
                onClick={handleAddCustomColor}
              >
                + Màu
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem', alignItems: 'center' }}>
            <button
              type="button"
              className="btn btn--blue btn--sm"
              onClick={handleGenerateMatrix}
            >
              <Plus size={14} />
              Tạo tổ hợp ({pickedSizes.length} Size × {pickedColors.length} Màu)
            </button>

            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                marginLeft: 'auto',
              }}
            >
              <select
                className="select"
                style={{ width: 82, minHeight: 34, paddingBlock: 2 }}
                value={singleSize}
                onChange={(e) => setSingleSize(e.target.value)}
              >
                {SIZE_ORDER.map((sz) => (
                  <option key={sz} value={sz}>
                    {sz}
                  </option>
                ))}
              </select>
              <input
                className="input"
                style={{ width: 120, minHeight: 34 }}
                placeholder="Tên màu"
                value={singleColor}
                onChange={(e) => setSingleColor(e.target.value)}
              />
              <button
                type="button"
                className="btn btn--outline btn--sm"
                onClick={handleAddSingleVariant}
              >
                Thêm lẻ
              </button>
            </div>
          </div>

          <div className="variant-tags">
            {form.variants.map((v, idx) => (
              <span key={`${v.size}-${v.color}-${idx}`} className="variant-tag">
                <span
                  className="color-swatch color-swatch--sm"
                  style={{ backgroundColor: resolveColorHex(v.color) }}
                />
                <span>
                  {v.color} · <strong>{v.size}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => handleRemoveVariant(idx)}
                  aria-label={`Xóa biến thể ${v.color} ${v.size}`}
                >
                  <X size={13} />
                </button>
              </span>
            ))}
          </div>
        </div>

        <div className="form-grid-2" style={{ alignItems: 'center' }}>
          {!isEdit && (
            <div className="field">
              <label className="field__label">
                Số lượng nhập kho ban đầu (mỗi biến thể SKU)
              </label>
              <input
                type="number"
                min="0"
                max="10000"
                className="input"
                value={form.initialQty}
                onChange={(e) => setForm((s) => ({ ...s, initialQty: e.target.value }))}
              />
              <span className="field__hint">
                Để &gt; 0 để hệ thống tự động lập phiếu nhập kho ngay sau khi tạo sản phẩm.
              </span>
            </div>
          )}

          <label className="checkbox-row" style={{ marginTop: isEdit ? 0 : '1rem' }}>
            <input
              type="checkbox"
              checked={form.active}
              onChange={(e) => setForm((s) => ({ ...s, active: e.target.checked }))}
            />
            <span>Hiển thị sản phẩm trên cửa hàng (Đang kinh doanh)</span>
          </label>
        </div>
      </form>
    </Modal>
  );
}
