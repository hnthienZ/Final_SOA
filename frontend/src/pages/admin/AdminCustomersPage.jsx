import { useCallback, useEffect, useState } from 'react';
import { Lock, RefreshCw, Search, Unlock, Users } from 'lucide-react';
import { adminApi } from '../../api/services.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useConfirm } from '../../context/ConfirmContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import Badge from '../../components/ui/Badge.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import Spinner from '../../components/ui/Spinner.jsx';
import { formatDate, formatNumber } from '../../utils/format.js';

export default function AdminCustomersPage() {
  const { user: currentUser } = useAuth();
  const confirm = useConfirm();
  const toast = useToast();

  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await adminApi.users(search.trim());
      setUsers(Array.isArray(list) ? list : []);
    } catch (err) {
      toast.error(err.message || 'Không thể tải danh sách khách hàng.');
    } finally {
      setLoading(false);
    }
  }, [search, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleToggleActive = async (targetUser) => {
    const nextActive = !targetUser.active;
    const ok = await confirm({
      title: nextActive ? 'Mở khóa tài khoản' : 'Khóa tài khoản người dùng',
      message: nextActive
        ? `Cho phép tài khoản "${targetUser.email}" đăng nhập và mua sắm trở lại?`
        : `Tài khoản "${targetUser.email}" sẽ bị từ chối truy cập tại cổng xác thực (403 Forbidden). Bạn chắc chắn chứ?`,
      confirmText: nextActive ? 'Mở khóa' : 'Khóa tài khoản',
      danger: !nextActive,
    });
    if (!ok) return;

    setBusyId(targetUser.id);
    try {
      await adminApi.setUserActive(targetUser.id, nextActive);
      setUsers((prev) =>
        prev.map((u) => (u.id === targetUser.id ? { ...u, active: nextActive } : u)),
      );
      toast.success(
        nextActive
          ? `Đã mở khóa tài khoản ${targetUser.email}.`
          : `Đã khóa tài khoản ${targetUser.email}.`,
      );
    } catch (err) {
      toast.error(err.message || 'Không thể cập nhật trạng thái tài khoản.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div>
      <div className="admin-page-head">
        <div>
          <h2 className="admin-page-head__title">Quản lý khách hàng &amp; Tài khoản</h2>
          <p className="admin-page-head__sub">
            Tra cứu hồ sơ người dùng trên Identity Service và kiểm soát quyền truy cập tài khoản.
          </p>
        </div>

        <button type="button" className="btn btn--outline btn--sm" onClick={load}>
          <RefreshCw size={14} />
          Làm mới
        </button>
      </div>

      <div className="admin-filter-bar">
        <div className="search-box">
          <Search size={16} />
          <input
            type="search"
            className="input"
            placeholder="Tìm theo tên, email hoặc số điện thoại..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <span className="text-muted" style={{ fontSize: '0.84rem' }}>
          Tổng cộng: <strong>{formatNumber(users.length)}</strong> tài khoản
        </span>
      </div>

      {loading ? (
        <Spinner label="Đang tải danh sách tài khoản..." />
      ) : users.length === 0 ? (
        <EmptyState
          icon={Users}
          title="Không tìm thấy khách hàng"
          description="Không có tài khoản nào khớp với từ khóa tìm kiếm."
        />
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Họ và tên</th>
                <th>Email / Điện thoại</th>
                <th>Vai trò</th>
                <th className="text-right">Địa chỉ lưu</th>
                <th>Trạng thái</th>
                <th>Ngày tham gia</th>
                <th className="text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => {
                const isSelf = String(u.id) === String(currentUser?.id);
                const active = u.active !== false;
                return (
                  <tr key={u.id}>
                    <td className="mono">#{u.id}</td>
                    <td style={{ fontWeight: 600 }}>{u.name || '—'}</td>
                    <td>
                      <div>{u.email}</div>
                      {u.phone && (
                        <div className="text-muted" style={{ fontSize: '0.76rem' }}>
                          {u.phone}
                        </div>
                      )}
                    </td>
                    <td>
                      <Badge tone={u.role === 'ADMIN' ? 'primary' : 'neutral'}>{u.role}</Badge>
                    </td>
                    <td className="text-right">{formatNumber(u.addressCount ?? 0)}</td>
                    <td>
                      <Badge tone={active ? 'success' : 'danger'}>
                        {active ? 'Hoạt động' : 'Đã khóa'}
                      </Badge>
                    </td>
                    <td style={{ fontSize: '0.8rem', color: '#64748b' }}>
                      {formatDate(u.createdAt, false)}
                    </td>
                    <td className="text-right">
                      {isSelf ? (
                        <span className="text-muted" style={{ fontSize: '0.78rem' }}>
                          Tài khoản hiện tại
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={busyId === u.id}
                          className={`btn btn--sm ${
                            active ? 'btn--danger-outline' : 'btn--outline'
                          }`}
                          onClick={() => handleToggleActive(u)}
                        >
                          {active ? <Lock size={13} /> : <Unlock size={13} />}
                          {active ? 'Khóa' : 'Mở khóa'}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
