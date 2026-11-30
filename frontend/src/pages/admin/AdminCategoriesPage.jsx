import { useCallback, useEffect, useState } from 'react';
import { Edit3, FolderTree, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { adminApi, catalogApi } from '../../api/services.js';
import Badge from '../../components/ui/Badge.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import Modal from '../../components/ui/Modal.jsx';
import Spinner from '../../components/ui/Spinner.jsx';
import { useConfirm } from '../../context/ConfirmContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { formatNumber } from '../../utils/format.js';

export default function AdminCategoriesPage() {
  const confirm = useConfirm();
  const toast = useToast();

  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ name: '', description: '' });
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await catalogApi.categories();
      setCategories(Array.isArray(list) ? list : []);
    } catch (err) {
      toast.error(err.message || 'Không thể tải danh mục.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setForm({ name: '', description: '' });
    setModalOpen(true);
  };

  const openEdit = (cat) => {
    setEditing(cat);
    setForm({ name: cat.name || '', description: cat.description || '' });
    setModalOpen(true);
  };

  const handleSave = async (event) => {
    event.preventDefault();
    if (!form.name.trim()) {
      toast.error('Vui lòng nhập tên danh mục.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        description: form.description.trim(),
      };
      if (editing) {
        await adminApi.updateCategory(editing._id || editing.id, payload);
        toast.success('Đã cập nhật danh mục.');
      } else {
        await adminApi.createCategory(payload);
        toast.success('Đã tạo danh mục mới.');
      }
      setModalOpen(false);
      load();
    } catch (err) {
      toast.error(err.message || 'Không thể lưu danh mục.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (cat) => {
    const ok = await confirm({
      title: 'Xóa danh mục',
      message: `Xác nhận xóa danh mục "${cat.name}"? (Hệ thống sẽ từ chối nếu danh mục vẫn còn sản phẩm).`,
      confirmText: 'Xóa danh mục',
      danger: true,
    });
    if (!ok) return;

    try {
      await adminApi.deleteCategory(cat._id || cat.id);
      toast.success(`Đã xóa danh mục "${cat.name}".`);
      load();
    } catch (err) {
      toast.error(err.message || 'Không thể xóa danh mục đang chứa sản phẩm.');
    }
  };

  return (
    <div>
      <div className="admin-page-head">
        <div>
          <h2 className="admin-page-head__title">Quản lý danh mục</h2>
          <p className="admin-page-head__sub">
            Phân nhóm bộ sưu tập sản phẩm hiển thị trên thanh điều hướng cửa hàng.
          </p>
        </div>

        <div className="admin-page-head__actions">
          <button type="button" className="btn btn--outline btn--sm" onClick={load}>
            <RefreshCw size={14} />
            Làm mới
          </button>
          <button type="button" className="btn btn--blue" onClick={openCreate}>
            <Plus size={16} />
            Thêm danh mục
          </button>
        </div>
      </div>

      {loading ? (
        <Spinner label="Đang tải danh mục..." />
      ) : categories.length === 0 ? (
        <EmptyState
          icon={FolderTree}
          title="Chưa có danh mục nào"
          description="Tạo danh mục đầu tiên để phân loại sản phẩm thời trang."
          action={
            <button type="button" className="btn btn--blue" onClick={openCreate}>
              Thêm danh mục
            </button>
          }
        />
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Tên danh mục</th>
                <th>Slug</th>
                <th>Mô tả</th>
                <th className="text-right">Số sản phẩm</th>
                <th className="text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {categories.map((cat) => {
                const id = cat._id || cat.id;
                return (
                  <tr key={id}>
                    <td style={{ fontWeight: 600 }}>{cat.name}</td>
                    <td className="mono text-muted">{cat.slug || '—'}</td>
                    <td className="text-muted">{cat.description || '—'}</td>
                    <td className="text-right">
                      <Badge tone={cat.productCount > 0 ? 'primary' : 'neutral'}>
                        {formatNumber(cat.productCount ?? 0)} sản phẩm
                      </Badge>
                    </td>
                    <td className="text-right">
                      <div style={{ display: 'inline-flex', gap: '0.4rem' }}>
                        <button
                          type="button"
                          className="btn btn--outline btn--sm"
                          onClick={() => openEdit(cat)}
                        >
                          <Edit3 size={14} />
                          Sửa
                        </button>
                        <button
                          type="button"
                          className="btn btn--danger-outline btn--sm"
                          onClick={() => handleDelete(cat)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Chỉnh sửa danh mục' : 'Thêm danh mục mới'}
        size="sm"
        footer={
          <>
            <button type="button" className="btn btn--ghost" onClick={() => setModalOpen(false)}>
              Hủy bỏ
            </button>
            <button
              type="submit"
              form="category-modal-form"
              className="btn btn--blue"
              disabled={saving}
            >
              {saving ? 'Đang lưu...' : 'Lưu danh mục'}
            </button>
          </>
        }
      >
        <form id="category-modal-form" className="form-stack" onSubmit={handleSave}>
          <div className="field">
            <label className="field__label" htmlFor="cat-name">
              Tên danh mục *
            </label>
            <input
              id="cat-name"
              className="input"
              placeholder="VD: Áo khoác, Sơ mi, Đầm Linen..."
              value={form.name}
              onChange={(e) => setForm((s) => ({ ...s, name: e.target.value }))}
            />
          </div>
          <div className="field">
            <label className="field__label" htmlFor="cat-desc">
              Mô tả ngắn
            </label>
            <textarea
              id="cat-desc"
              className="input"
              rows={3}
              placeholder="Mô tả phong cách và chất liệu đặc trưng của danh mục..."
              value={form.description}
              onChange={(e) => setForm((s) => ({ ...s, description: e.target.value }))}
            />
          </div>
        </form>
      </Modal>
    </div>
  );
}
