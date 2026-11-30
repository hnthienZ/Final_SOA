import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Boxes,
  CreditCard,
  ExternalLink,
  FolderTree,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  Package,
  ShoppingBag,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import Modal from '../components/ui/Modal.jsx';

const NAV_ITEMS = [
  { to: '/admin', label: 'Tổng quan & Doanh thu', Icon: LayoutDashboard, end: true },
  { to: '/admin/orders', label: 'Quản lý đơn hàng', Icon: ShoppingBag },
  { to: '/admin/products', label: 'Sản phẩm', Icon: Package },
  { to: '/admin/categories', label: 'Danh mục', Icon: FolderTree },
  { to: '/admin/inventory', label: 'Quản lý tồn kho', Icon: Boxes },
  { to: '/admin/payments', label: 'Đối soát thanh toán', Icon: CreditCard },
  { to: '/admin/customers', label: 'Khách hàng', Icon: Users },
  { to: '/admin/notifications', label: 'Nhật ký Email / Sự kiện', Icon: Mail },
];

export default function AdminLayout() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  const currentNav =
    NAV_ITEMS.find((item) =>
      item.end ? location.pathname === item.to : location.pathname.startsWith(item.to),
    ) || NAV_ITEMS[0];

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const renderLinks = () => (
    <>
      <div className="admin-nav-section">Vận hành cửa hàng</div>
      {NAV_ITEMS.slice(0, 5).map(({ to, label, Icon, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          className={({ isActive }) =>
            `admin-nav-link ${isActive ? 'admin-nav-link--active' : ''}`
          }
        >
          <Icon size={18} aria-hidden="true" />
          <span>{label}</span>
        </NavLink>
      ))}

      <div className="admin-nav-section">Tài chính &amp; Hệ thống</div>
      {NAV_ITEMS.slice(5).map(({ to, label, Icon }) => (
        <NavLink
          key={to}
          to={to}
          className={({ isActive }) =>
            `admin-nav-link ${isActive ? 'admin-nav-link--active' : ''}`
          }
        >
          <Icon size={18} aria-hidden="true" />
          <span>{label}</span>
        </NavLink>
      ))}
    </>
  );

  return (
    <div className="admin-shell">
      <aside className="admin-sidebar admin-sidebar--desktop" aria-label="Điều hướng quản trị">
        <div className="admin-sidebar__brand">
          <Link to="/admin" className="admin-sidebar__logo">
            ATELIER
          </Link>
          <span className="admin-sidebar__tag">Admin</span>
        </div>

        <nav className="admin-sidebar__nav">{renderLinks()}</nav>

        <div className="admin-sidebar__footer">
          <Link to="/" className="admin-nav-link">
            <ExternalLink size={17} aria-hidden="true" />
            <span>Xem cửa hàng</span>
          </Link>
          <button
            type="button"
            className="admin-nav-link"
            onClick={handleLogout}
            style={{ width: '100%', textAlign: 'left', color: '#fca5a5' }}
          >
            <LogOut size={17} aria-hidden="true" />
            <span>Đăng xuất</span>
          </button>
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      <Modal
        open={mobileOpen}
        onClose={() => setMobileOpen(false)}
        title="ATELIER ADMIN"
        subtitle="Hệ thống quản trị SOA"
        variant="drawer-left"
      >
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '0.25rem',
            background: '#0f172a',
            margin: '-1.4rem',
            padding: '1rem',
            minHeight: '100%',
          }}
        >
          {renderLinks()}
          <div style={{ borderTop: '1px solid rgba(255,255,255,0.1)', marginTop: '1rem', paddingTop: '0.75rem' }}>
            <Link to="/" className="admin-nav-link">
              <ExternalLink size={17} aria-hidden="true" />
              <span>Xem cửa hàng</span>
            </Link>
          </div>
        </div>
      </Modal>

      <div className="admin-main-wrap">
        <header className="admin-topbar">
          <div className="admin-topbar__left">
            <button
              type="button"
              className="icon-btn admin-mobile-toggle"
              onClick={() => setMobileOpen(true)}
              aria-label="Mở menu quản trị"
            >
              <Menu size={20} aria-hidden="true" />
            </button>
            <h1 className="admin-topbar__title">{currentNav.label}</h1>
          </div>

          <div className="admin-topbar__right">
            <Link to="/" className="btn btn--outline btn--sm">
              <ExternalLink size={15} aria-hidden="true" />
              Xem cửa hàng
            </Link>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.55rem',
                paddingLeft: '0.75rem',
                borderLeft: '1px solid var(--admin-border)',
              }}
            >
              <span className="user-menu__avatar" style={{ background: '#2563eb' }}>
                {(user?.name || 'A').charAt(0).toUpperCase()}
              </span>
              <div style={{ lineHeight: 1.25 }}>
                <div style={{ fontSize: '0.82rem', fontWeight: 600 }}>{user?.name || 'Admin'}</div>
                <div style={{ fontSize: '0.72rem', color: '#64748b' }}>{user?.email}</div>
              </div>
            </div>
          </div>
        </header>

        <main className="admin-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
