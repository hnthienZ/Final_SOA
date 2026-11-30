import { useCallback, useEffect, useState } from 'react';
import { Edit3, KeyRound, MapPin, Plus, Star, Trash2, User } from 'lucide-react';
import { userApi } from '../../api/services.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useConfirm } from '../../context/ConfirmContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import Badge from '../../components/ui/Badge.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import Modal from '../../components/ui/Modal.jsx';
import Spinner from '../../components/ui/Spinner.jsx';
import { PHONE_PATTERN, formatDate } from '../../utils/format.js';

export default function AccountPage() {
  const { user, updateUser } = useAuth();
  const confirm = useConfirm();
  const toast = useToast();

  const [tab, setTab] = useState('profile'); // 'profile' | 'addresses' | 'password'
  const [loading, setLoading] = useState(true);

  // Profile form
  const [profile, setProfile] = useState({
    name: user?.name || '',
    phone: user?.phone || '',
    email: user?.email || '',
    createdAt: user?.createdAt || '',
  });
  const [savingProfile, setSavingProfile] = useState(false);

  // Addresses state
  const [addresses, setAddresses] = useState([]);
  const [addrModalOpen, setAddrModalOpen] = useState(false);
  const [editingAddr, setEditingAddr] = useState(null);
  const [addrForm, setAddrForm] = useState({
    recipient: '',
    phone: '',
    line: '',
    isDefault: false,
  });
  const [savingAddr, setSavingAddr] = useState(false);

  // Password form
  const [pwForm, setPwForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [savingPw, setSavingPw] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [me, addrList] = await Promise.all([
        userApi.me().catch(() => user),
        userApi.addresses().catch(() => []),
      ]);
      if (me) {
        setProfile({
          name: me.name || '',
          phone: me.phone || '',
          email: me.email || '',
          createdAt: me.createdAt || '',
        });
        updateUser(me);
      }
      setAddresses(Array.isArray(addrList) ? addrList : []);
    } finally {
      setLoading(false);
    }
  }, [updateUser, user]);

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSaveProfile = async (event) => {
    event.preventDefault();
    if (!profile.name.trim()) {
      toast.error('Vui lòng nhập họ và tên.');
      return;
    }
    if (profile.phone.trim() && !PHONE_PATTERN.test(profile.phone.trim())) {
      toast.error('Số điện thoại không hợp lệ.');
      return;
    }

    setSavingProfile(true);
    try {
      const updated = await userApi.updateMe({
        name: profile.name.trim(),
        phone: profile.phone.trim(),
      });
      updateUser(updated);
      toast.success('Đã cập nhật thông tin cá nhân.');
    } catch (err) {
      toast.error(err.message || 'Không thể lưu hồ sơ.');
    } finally {
      setSavingProfile(false);
    }
  };

  const openCreateAddr = () => {
    setEditingAddr(null);
    setAddrForm({
      recipient: profile.name || '',
      phone: profile.phone || '',
      line: '',
      isDefault: addresses.length === 0,
    });
    setAddrModalOpen(true);
  };

  const openEditAddr = (addr) => {
    setEditingAddr(addr);
    setAddrForm({
      recipient: addr.recipient || '',
      phone: addr.phone || '',
      line: addr.line || '',
      isDefault: Boolean(addr.isDefault),
    });
    setAddrModalOpen(true);
  };

  const handleSaveAddress = async (event) => {
    event.preventDefault();
    if (!addrForm.recipient.trim()) {
      toast.error('Vui lòng nhập họ tên người nhận.');
      return;
    }
    if (!PHONE_PATTERN.test(addrForm.phone.trim())) {
      toast.error('Số điện thoại không hợp lệ (10–11 chữ số).');
      return;
    }
    if (addrForm.line.trim().length < 8) {
      toast.error('Vui lòng nhập địa chỉ chi tiết.');
      return;
    }

    setSavingAddr(true);
    try {
      const payload = {
        recipient: addrForm.recipient.trim(),
        phone: addrForm.phone.trim(),
        line: addrForm.line.trim(),
        isDefault: addrForm.isDefault,
      };
      if (editingAddr) {
        await userApi.updateAddress(editingAddr.id, payload);
        toast.success('Đã cập nhật địa chỉ.');
      } else {
        await userApi.createAddress(payload);
        toast.success('Đã thêm địa chỉ mới.');
      }
      const nextList = await userApi.addresses();
      setAddresses(Array.isArray(nextList) ? nextList : []);
      setAddrModalOpen(false);
    } catch (err) {
      toast.error(err.message || 'Không thể lưu địa chỉ.');
    } finally {
      setSavingAddr(false);
    }
  };

  const handleSetDefault = async (addr) => {
    try {
      await userApi.updateAddress(addr.id, {
        recipient: addr.recipient,
        phone: addr.phone,
        line: addr.line,
        isDefault: true,
      });
      const nextList = await userApi.addresses();
      setAddresses(Array.isArray(nextList) ? nextList : []);
      toast.success('Đã đặt địa chỉ mặc định.');
    } catch (err) {
      toast.error(err.message || 'Không thể cập nhật mặc định.');
    }
  };

  const handleDeleteAddress = async (addr) => {
    const ok = await confirm({
      title: 'Xóa địa chỉ',
      message: `Xóa địa chỉ nhận hàng của "${addr.recipient}" khỏi sổ địa chỉ?`,
      confirmText: 'Xóa địa chỉ',
      danger: true,
    });
    if (!ok) return;
    try {
      await userApi.deleteAddress(addr.id);
      setAddresses((list) => list.filter((a) => a.id !== addr.id));
      toast.info('Đã xóa địa chỉ.');
    } catch (err) {
      toast.error(err.message || 'Không thể xóa địa chỉ.');
    }
  };

  const handleChangePassword = async (event) => {
    event.preventDefault();
    if (!pwForm.currentPassword) {
      toast.error('Vui lòng nhập mật khẩu hiện tại.');
      return;
    }
    if (pwForm.newPassword.length < 6) {
      toast.error('Mật khẩu mới cần tối thiểu 6 ký tự.');
      return;
    }
    if (pwForm.newPassword !== pwForm.confirmPassword) {
      toast.error('Mật khẩu xác nhận không khớp.');
      return;
    }

    setSavingPw(true);
    try {
      await userApi.changePassword({
        currentPassword: pwForm.currentPassword,
        newPassword: pwForm.newPassword,
      });
      setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      toast.success('Đổi mật khẩu thành công!');
    } catch (err) {
      toast.error(err.message || 'Không thể đổi mật khẩu.');
    } finally {
      setSavingPw(false);
    }
  };

  if (loading) return <Spinner label="Đang tải thông tin tài khoản..." />;

  return (
    <div className="container page-section" style={{ maxWidth: 960 }}>
      <div className="page-header">
        <h1 className="page-header__title">Tài khoản của tôi</h1>
        <p className="page-header__sub">
          Quản lý hồ sơ cá nhân, sổ địa chỉ giao nhận và bảo mật tài khoản.
        </p>
      </div>

      <div className="tabs" style={{ marginBottom: '1.75rem' }} role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'profile'}
          className={`tab-btn ${tab === 'profile' ? 'tab-btn--active' : ''}`}
          onClick={() => setTab('profile')}
        >
          <User size={15} />
          Thông tin cá nhân
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'addresses'}
          className={`tab-btn ${tab === 'addresses' ? 'tab-btn--active' : ''}`}
          onClick={() => setTab('addresses')}
        >
          <MapPin size={15} />
          Sổ địa chỉ ({addresses.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'password'}
          className={`tab-btn ${tab === 'password' ? 'tab-btn--active' : ''}`}
          onClick={() => setTab('password')}
        >
          <KeyRound size={15} />
          Đổi mật khẩu
        </button>
      </div>

      {tab === 'profile' && (
        <form className="checkout-block" onSubmit={handleSaveProfile} style={{ maxWidth: 620 }}>
          <h2 className="checkout-block__title">Hồ sơ thành viên</h2>
          <div className="form-stack">
            <div className="field">
              <label className="field__label">Địa chỉ Email</label>
              <input className="input" value={profile.email} disabled />
              <span className="field__hint">
                Email dùng để đăng nhập và nhận thông báo đơn hàng. Tham gia từ:{' '}
                {formatDate(profile.createdAt, false)}
              </span>
            </div>

            <div className="field">
              <label className="field__label" htmlFor="acc-name">
                Họ và tên *
              </label>
              <input
                id="acc-name"
                className="input"
                value={profile.name}
                onChange={(e) => setProfile((s) => ({ ...s, name: e.target.value }))}
              />
            </div>

            <div className="field">
              <label className="field__label" htmlFor="acc-phone">
                Số điện thoại
              </label>
              <input
                id="acc-phone"
                type="tel"
                className="input"
                placeholder="0901234567"
                value={profile.phone}
                onChange={(e) => setProfile((s) => ({ ...s, phone: e.target.value }))}
              />
            </div>

            <div>
              <button type="submit" className="btn btn--primary" disabled={savingProfile}>
                {savingProfile ? 'Đang lưu...' : 'Lưu thay đổi'}
              </button>
            </div>
          </div>
        </form>
      )}

      {tab === 'addresses' && (
        <div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: '1rem',
            }}
          >
            <h2 style={{ fontSize: '1.05rem', fontWeight: 600 }}>Địa chỉ giao nhận đã lưu</h2>
            <button type="button" className="btn btn--primary btn--sm" onClick={openCreateAddr}>
              <Plus size={15} />
              Thêm địa chỉ mới
            </button>
          </div>

          {addresses.length === 0 ? (
            <EmptyState
              icon={MapPin}
              title="Chưa có địa chỉ nào"
              description="Lưu sẵn địa chỉ nhận hàng để thanh toán nhanh chóng hơn trong những lần mua tới."
              action={
                <button type="button" className="btn btn--primary" onClick={openCreateAddr}>
                  Thêm địa chỉ đầu tiên
                </button>
              }
            />
          ) : (
            <div className="address-grid">
              {addresses.map((addr) => (
                <article
                  key={addr.id}
                  className="checkout-block"
                  style={{ marginBottom: 0, display: 'flex', flexDirection: 'column', gap: '0.6rem' }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <strong style={{ fontSize: '0.95rem' }}>{addr.recipient}</strong>
                    {addr.isDefault && <Badge tone="success">Mặc định</Badge>}
                  </div>
                  <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                    ĐT: {addr.phone}
                  </div>
                  <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', flex: 1 }}>
                    {addr.line}
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.5rem',
                      paddingTop: '0.65rem',
                      borderTop: '1px solid var(--border-subtle)',
                      flexWrap: 'wrap',
                    }}
                  >
                    <button
                      type="button"
                      className="btn btn--outline btn--sm"
                      onClick={() => openEditAddr(addr)}
                    >
                      <Edit3 size={13} />
                      Sửa
                    </button>
                    {!addr.isDefault && (
                      <button
                        type="button"
                        className="btn btn--ghost btn--sm"
                        onClick={() => handleSetDefault(addr)}
                      >
                        <Star size={13} />
                        Đặt mặc định
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      style={{ color: 'var(--color-danger)', marginLeft: 'auto' }}
                      onClick={() => handleDeleteAddress(addr)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'password' && (
        <form className="checkout-block" onSubmit={handleChangePassword} style={{ maxWidth: 520 }}>
          <h2 className="checkout-block__title">Thay đổi mật khẩu</h2>
          <div className="form-stack">
            <div className="field">
              <label className="field__label" htmlFor="pw-current">
                Mật khẩu hiện tại *
              </label>
              <input
                id="pw-current"
                type="password"
                className="input"
                autoComplete="current-password"
                value={pwForm.currentPassword}
                onChange={(e) => setPwForm((s) => ({ ...s, currentPassword: e.target.value }))}
              />
            </div>

            <div className="field">
              <label className="field__label" htmlFor="pw-new">
                Mật khẩu mới (tối thiểu 6 ký tự) *
              </label>
              <input
                id="pw-new"
                type="password"
                className="input"
                autoComplete="new-password"
                value={pwForm.newPassword}
                onChange={(e) => setPwForm((s) => ({ ...s, newPassword: e.target.value }))}
              />
            </div>

            <div className="field">
              <label className="field__label" htmlFor="pw-confirm">
                Nhập lại mật khẩu mới *
              </label>
              <input
                id="pw-confirm"
                type="password"
                className="input"
                autoComplete="new-password"
                value={pwForm.confirmPassword}
                onChange={(e) => setPwForm((s) => ({ ...s, confirmPassword: e.target.value }))}
              />
            </div>

            <div>
              <button type="submit" className="btn btn--primary" disabled={savingPw}>
                {savingPw ? 'Đang cập nhật...' : 'Cập nhật mật khẩu'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Address Modal */}
      <Modal
        open={addrModalOpen}
        onClose={() => setAddrModalOpen(false)}
        title={editingAddr ? 'Chỉnh sửa địa chỉ' : 'Thêm địa chỉ giao nhận'}
        size="sm"
        footer={
          <>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => setAddrModalOpen(false)}
            >
              Hủy
            </button>
            <button
              type="submit"
              form="address-modal-form"
              className="btn btn--primary"
              disabled={savingAddr}
            >
              {savingAddr ? 'Đang lưu...' : 'Lưu địa chỉ'}
            </button>
          </>
        }
      >
        <form id="address-modal-form" className="form-stack" onSubmit={handleSaveAddress}>
          <div className="field">
            <label className="field__label" htmlFor="modal-recipient">
              Họ và tên người nhận *
            </label>
            <input
              id="modal-recipient"
              className="input"
              value={addrForm.recipient}
              onChange={(e) => setAddrForm((s) => ({ ...s, recipient: e.target.value }))}
            />
          </div>
          <div className="field">
            <label className="field__label" htmlFor="modal-phone">
              Số điện thoại *
            </label>
            <input
              id="modal-phone"
              type="tel"
              className="input"
              placeholder="0901234567"
              value={addrForm.phone}
              onChange={(e) => setAddrForm((s) => ({ ...s, phone: e.target.value }))}
            />
          </div>
          <div className="field">
            <label className="field__label" htmlFor="modal-line">
              Địa chỉ chi tiết *
            </label>
            <textarea
              id="modal-line"
              className="input"
              rows={3}
              placeholder="Số nhà, đường, phường/xã, quận/huyện, tỉnh/thành phố"
              value={addrForm.line}
              onChange={(e) => setAddrForm((s) => ({ ...s, line: e.target.value }))}
            />
          </div>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={addrForm.isDefault}
              onChange={(e) => setAddrForm((s) => ({ ...s, isDefault: e.target.checked }))}
            />
            <span>Đặt làm địa chỉ giao hàng mặc định</span>
          </label>
        </form>
      </Modal>
    </div>
  );
}
