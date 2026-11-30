import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  ChevronDown,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Search,
  Server,
  ShoppingBag,
  User,
} from 'lucide-react';
import { catalogApi, paymentApi, systemApi } from '../api/services.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import Modal from '../components/ui/Modal.jsx';

export default function StoreLayout() {
  const { user, isAuthenticated, isAdmin, logout } = useAuth();
  const { count: cartCount } = useCart();
  const navigate = useNavigate();
  const location = useLocation();

  const [categories, setCategories] = useState([]);
  const [notifCount, setNotifCount] = useState(0);
  const [healthStatus, setHealthStatus] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    catalogApi
      .categories()
      .then((list) => setCategories(Array.isArray(list) ? list : []))
      .catch(() => {});

    systemApi
      .health()
      .then((res) => setHealthStatus(res?.status || 'UP'))
      .catch(() => setHealthStatus(null));
  }, []);

  useEffect(() => {
    if (!isAuthenticated) {
      setNotifCount(0);
      return;
    }
    paymentApi
      .notifications()
      .then((list) => {
        if (Array.isArray(list)) setNotifCount(list.length);
      })
      .catch(() => {});
  }, [isAuthenticated, location.pathname]);

  useEffect(() => {
    setUserMenuOpen(false);
    setMobileMenuOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    const handleOutside = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const handleSearchSubmit = (event) => {
    event.preventDefault();
    const q = searchTerm.trim();
    navigate(q ? `/shop?search=${encodeURIComponent(q)}` : '/shop');
  };

  const handleLogout = () => {
    logout();
    setUserMenuOpen(false);
    navigate('/');
  };

  const activeCategory = new URLSearchParams(location.search).get('category') || '';

  return (
    <div className="store-shell">
      <div className="promo-bar">
        Miễn phí vận chuyển toàn quốc cho đơn hàng từ <strong>500.000₫</strong> · Thanh toán an toàn qua{' '}
        <strong>VNPay &amp; COD</strong>
      </div>

      <header className="store-header">
        <div className="container store-header__inner">
          <div className="store-header__left">
            <button
              type="button"
              className="icon-btn mobile-menu-btn"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Mở menu điều hướng"
            >
              <Menu size={20} aria-hidden="true" />
            </button>

            <Link to="/" className="store-brand" aria-label="Trang chủ ATELIER">
              ATELIER
            </Link>

            <nav className="store-nav" aria-label="Danh mục cửa hàng">
              <NavLink
                to="/shop"
                end
                className={({ isActive }) =>
                  `store-nav__link ${isActive && !activeCategory ? 'store-nav__link--active' : ''}`
                }
              >
                Tất cả sản phẩm
              </NavLink>
              {categories.slice(0, 5).map((cat) => {
                const isCatActive = activeCategory === cat.name;
                return (
                  <Link
                    key={cat._id || cat.name}
                    to={`/shop?category=${encodeURIComponent(cat.name)}`}
                    className={`store-nav__link ${isCatActive ? 'store-nav__link--active' : ''}`}
                  >
                    {cat.name}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="store-header__right">
            <form className="header-search" onSubmit={handleSearchSubmit} role="search">
              <input
                type="search"
                className="header-search__input"
                placeholder="Tìm kiếm sản phẩm..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                aria-label="Tìm kiếm sản phẩm"
              />
              <button type="submit" className="header-search__btn" aria-label="Tìm kiếm">
                <Search size={15} aria-hidden="true" />
              </button>
            </form>

            {isAuthenticated && (
              <Link
                to="/notifications"
                className="icon-btn"
                aria-label={`Thông báo (${notifCount})`}
                title="Thông báo"
              >
                <Bell size={19} aria-hidden="true" />
                {notifCount > 0 && (
                  <span className="icon-badge icon-badge--warm">
                    {notifCount > 99 ? '99+' : notifCount}
                  </span>
                )}
              </Link>
            )}

            <Link
              to="/cart"
              className="icon-btn"
              aria-label={`Giỏ hàng (${cartCount} sản phẩm)`}
              title="Giỏ hàng"
            >
              <ShoppingBag size={19} aria-hidden="true" />
              {cartCount > 0 && <span className="icon-badge">{cartCount > 99 ? '99+' : cartCount}</span>}
            </Link>

            {isAuthenticated ? (
              <div className="user-menu" ref={menuRef}>
                <button
                  type="button"
                  className="user-menu__trigger"
                  onClick={() => setUserMenuOpen((v) => !v)}
                  aria-expanded={userMenuOpen}
                  aria-haspopup="menu"
                >
                  <span className="user-menu__avatar">
                    {(user?.name || user?.email || 'U').charAt(0).toUpperCase()}
                  </span>
                  <span style={{ maxWidth: 110, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {user?.name || 'Tài khoản'}
                  </span>
                  <ChevronDown size={14} aria-hidden="true" />
                </button>

                {userMenuOpen && (
                  <div className="user-menu__dropdown" role="menu">
                    <div className="user-menu__info">
                      <div className="user-menu__name">{user?.name}</div>
                      <div className="user-menu__email">{user?.email}</div>
                    </div>
                    {isAdmin && (
                      <Link
                        to="/admin"
                        className="user-menu__item user-menu__item--admin"
                        role="menuitem"
                      >
                        <LayoutDashboard size={16} aria-hidden="true" />
                        Quản trị hệ thống
                      </Link>
                    )}
                    <Link to="/orders" className="user-menu__item" role="menuitem">
                      <Package size={16} aria-hidden="true" />
                      Đơn hàng của tôi
                    </Link>
                    <Link to="/notifications" className="user-menu__item" role="menuitem">
                      <Bell size={16} aria-hidden="true" />
                      Thông báo ({notifCount})
                    </Link>
                    <Link to="/account" className="user-menu__item" role="menuitem">
                      <User size={16} aria-hidden="true" />
                      Hồ sơ &amp; Sổ địa chỉ
                    </Link>
                    <button
                      type="button"
                      className="user-menu__item user-menu__item--danger"
                      onClick={handleLogout}
                      role="menuitem"
                    >
                      <LogOut size={16} aria-hidden="true" />
                      Đăng xuất
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <Link to="/login" className="btn btn--primary btn--sm">
                Đăng nhập
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Navigation Drawer */}
      <Modal
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        title="ATELIER"
        subtitle="Thời trang tối giản đương đại"
        variant="drawer-left"
      >
        <form onSubmit={handleSearchSubmit} style={{ marginBottom: '1rem' }}>
          <div className="search-box" style={{ maxWidth: '100%' }}>
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              className="input"
              placeholder="Tìm sản phẩm..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
        </form>

        <div className="mobile-nav-list">
          <Link to="/">Trang chủ</Link>
          <Link to="/shop">Tất cả sản phẩm</Link>
          {categories.map((cat) => (
            <Link
              key={cat._id || cat.name}
              to={`/shop?category=${encodeURIComponent(cat.name)}`}
            >
              <span>{cat.name}</span>
              {typeof cat.productCount === 'number' && (
                <span className="text-muted" style={{ fontSize: '0.8rem' }}>
                  {cat.productCount}
                </span>
              )}
            </Link>
          ))}
          {isAuthenticated ? (
            <>
              <Link to="/orders">Đơn hàng của tôi</Link>
              <Link to="/notifications">Thông báo ({notifCount})</Link>
              <Link to="/account">Tài khoản &amp; Địa chỉ</Link>
              {isAdmin && (
                <Link to="/admin" style={{ color: 'var(--color-info)', fontWeight: 600 }}>
                  Bảng điều khiển Admin →
                </Link>
              )}
            </>
          ) : (
            <Link to="/login">Đăng nhập / Đăng ký</Link>
          )}
        </div>
      </Modal>

      <main className="store-main">
        <Outlet />
      </main>

      <footer className="store-footer">
        <div className="container">
          <div className="store-footer__grid">
            <div>
              <div className="store-footer__brand">ATELIER</div>
              <p style={{ fontSize: '0.875rem', lineHeight: 1.7, maxWidth: 340 }}>
                Thiết kế tối giản lấy cảm hứng từ kiến trúc đương đại. Chất liệu tự nhiên tuyển chọn,
                đường cắt chuẩn mực và bền vững vượt qua các mùa mốt.
              </p>
            </div>

            <div>
              <h3 className="store-footer__heading">Bộ sưu tập</h3>
              <div className="store-footer__links">
                <Link to="/shop">Tất cả thiết kế</Link>
                {categories.slice(0, 4).map((cat) => (
                  <Link
                    key={cat._id || cat.name}
                    to={`/shop?category=${encodeURIComponent(cat.name)}`}
                  >
                    {cat.name}
                  </Link>
                ))}
              </div>
            </div>

            <div>
              <h3 className="store-footer__heading">Chăm sóc khách hàng</h3>
              <div className="store-footer__links">
                <Link to="/orders">Tra cứu đơn hàng</Link>
                <Link to="/cart">Giỏ hàng của bạn</Link>
                <Link to="/account">Sổ địa chỉ giao nhận</Link>
                <Link to="/notifications">Thông báo đơn hàng</Link>
              </div>
            </div>

            <div>
              <h3 className="store-footer__heading">Kiến trúc hệ thống SOA</h3>
              <div className="soa-badge-box">
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    color: '#fafaf9',
                    fontWeight: 600,
                    marginBottom: '0.45rem',
                  }}
                >
                  <Server size={15} aria-hidden="true" />
                  <span>Microservices Gateway</span>
                  {healthStatus && (
                    <span
                      style={{
                        marginLeft: 'auto',
                        fontSize: '0.68rem',
                        padding: '1px 7px',
                        borderRadius: 999,
                        background:
                          healthStatus === 'UP'
                            ? 'rgba(34,197,94,0.22)'
                            : 'rgba(245,158,11,0.25)',
                        color: healthStatus === 'UP' ? '#86efac' : '#fde68a',
                      }}
                    >
                      {healthStatus}
                    </span>
                  )}
                </div>
                <p style={{ lineHeight: 1.55, color: '#a8a29e' }}>
                  API Gateway · Auth (PG) · Catalog (MongoDB) · Inventory (PG + Redis) · Order
                  (Outbox + RabbitMQ) · Payment (VNPay HMAC-SHA512)
                </p>
              </div>
            </div>
          </div>

          <div className="store-footer__bottom">
            <span>© {new Date().getFullYear()} ATELIER Fashion Studio. Bảo lưu mọi quyền.</span>
            <span>Hotline CSKH: 1900 6868 (08:30 – 21:30) · TP. Hồ Chí Minh</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
