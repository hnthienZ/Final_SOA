import { useCallback, useEffect, useState } from 'react';
import { Edit3, Package, Plus, RefreshCw, Search, Trash2 } from 'lucide-react';
import { adminApi, catalogApi } from '../../api/services.js';
import Badge from '../../components/ui/Badge.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import Spinner from '../../components/ui/Spinner.jsx';
import { useConfirm } from '../../context/ConfirmContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { FALLBACK_IMAGE, formatMoney, productImage } from '../../utils/format.js';
import ProductFormModal from './ProductFormModal.jsx';

export default function AdminProductsPage() {
  const confirm = useConfirm();
  const toast = useToast();

  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);

  const loadCategories = useCallback(() => {
    catalogApi
      .categories()
      .then((list) => setCategories(Array.isArray(list) ? list : []))
      .catch(() => {});
  }, []);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    try {
      const data = await adminApi.products({ search: search.trim(), category });
      setProducts(Array.isArray(data) ? data : data?.items || []);
    } catch (err) {
      toast.error(err.message || 'Không thể tải danh sách sản phẩm.');
    } finally {
      setLoading(false);
    }
  }, [search, category, toast]);

  useEffect(() => {
    loadCategories();
  }, [loadCategories]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  const handleOpenCreate = () => {
    setEditingProduct(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (prod) => {
    setEditingProduct(prod);
    setModalOpen(true);
  };

  const handleDelete = async (prod) => {
    const ok = await confirm({
      title: 'Xóa sản phẩm',
      message: `Bạn có chắc chắn muốn xóa sản phẩm "${prod.name}"? Sự kiện xóa sẽ được đồng bộ sang dịch vụ Tồn kho.`,
      confirmText: 'Xóa sản phẩm',
      danger: true,
    });
    if (!ok) return;

    try {
      await adminApi.deleteProduct(prod._id || prod.id);
      toast.success(`Đã xóa sản phẩm "${prod.name}".`);
      loadProducts();
    } catch (err) {
      toast.error(err.message || 'Không thể xóa sản phẩm.');
    }
  };

  return (
    <div>
      <div className="admin-page-head">
        <div>
          <h2 className="admin-page-head__title">Quản lý sản phẩm</h2>
          <p className="admin-page-head__sub">
            Quản lý danh mục thiết kế, hình ảnh Cloudinary/Local và các biến thể màu sắc — kích cỡ.
          </p>
        </div>

        <div className="admin-page-head__actions">
          <button type="button" className="btn btn--outline btn--sm" onClick={loadProducts}>
            <RefreshCw size={14} />
            Làm mới
          </button>
          <button type="button" className="btn btn--blue" onClick={handleOpenCreate}>
            <Plus size={16} />
            Thêm sản phẩm
          </button>
        </div>
      </div>

      <div className="admin-filter-bar">
        <div className="search-box">
          <Search size={16} />
          <input
            type="search"
            className="input"
            placeholder="Tìm theo tên hoặc mã sản phẩm..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
          <select
            className="select"
            style={{ width: 210 }}
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="">Tất cả danh mục</option>
            {categories.map((cat) => (
              <option key={cat._id || cat.name} value={cat.name}>
                {cat.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {loading ? (
        <Spinner label="Đang tải danh mục sản phẩm..." />
      ) : products.length === 0 ? (
        <EmptyState
          icon={Package}
          title="Chưa có sản phẩm phù hợp"
          description="Hãy thêm sản phẩm mới hoặc xóa bộ lọc tìm kiếm hiện tại."
          action={
            <button type="button" className="btn btn--blue" onClick={handleOpenCreate}>
              <Plus size={16} />
              Tạo sản phẩm mới
            </button>
          }
        />
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Sản phẩm</th>
                <th>Mã SP</th>
                <th>Danh mục</th>
                <th className="text-right">Giá bán</th>
                <th className="text-right">Biến thể</th>
                <th>Trạng thái</th>
                <th className="text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {products.map((prod) => {
                const id = prod._id || prod.id;
                const active = prod.active !== false;
                return (
                  <tr key={id}>
                    <td>
                      <div className="product-cell">
                        <img
                          src={productImage(prod) || FALLBACK_IMAGE}
                          alt={prod.name}
                          className="table-thumb"
                          onError={(e) => {
                            e.currentTarget.src = FALLBACK_IMAGE;
                          }}
                        />
                        <div>
                          <div style={{ fontWeight: 600 }}>{prod.name}</div>
                          {prod.material && (
                            <div className="text-muted" style={{ fontSize: '0.76rem' }}>
                              {prod.material}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="mono">{prod.code || String(id).slice(-6).toUpperCase()}</td>
                    <td>
                      <Badge tone="neutral">{prod.category}</Badge>
                    </td>
                    <td className="text-right" style={{ fontWeight: 600 }}>
                      {formatMoney(prod.price)}
                    </td>
                    <td className="text-right">
                      <strong>{(prod.variants || []).length}</strong> SKU
                    </td>
                    <td>
                      <Badge tone={active ? 'success' : 'neutral'}>
                        {active ? 'Đang bán' : 'Đang ẩn'}
                      </Badge>
                    </td>
                    <td className="text-right">
                      <div style={{ display: 'inline-flex', gap: '0.4rem' }}>
                        <button
                          type="button"
                          className="btn btn--outline btn--sm"
                          onClick={() => handleOpenEdit(prod)}
                        >
                          <Edit3 size={14} />
                          Sửa
                        </button>
                        <button
                          type="button"
                          className="btn btn--danger-outline btn--sm"
                          onClick={() => handleDelete(prod)}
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

      <ProductFormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        editingProduct={editingProduct}
        categories={categories}
        onSaved={loadProducts}
      />
    </div>
  );
}
