import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Shield, UserCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { EMAIL_PATTERN, PHONE_PATTERN } from '../../utils/format.js';

export default function AuthPage({ mode = 'login' }) {
  const isLogin = mode === 'login';
  const { login, register } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
  });
  const [errors, setErrors] = useState({});
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const returnPath = location.state?.from || '/';

  const redirectAfterAuth = (loggedInUser) => {
    if (loggedInUser?.role === 'ADMIN') {
      const target = returnPath.startsWith('/admin') ? returnPath : '/admin';
      navigate(target, { replace: true });
      return;
    }
    navigate(returnPath, { replace: true });
  };

  const validate = () => {
    const nextErr = {};
    if (!isLogin && !form.name.trim()) {
      nextErr.name = 'Vui lòng nhập họ và tên.';
    }
    if (!EMAIL_PATTERN.test(form.email.trim())) {
      nextErr.email = 'Địa chỉ email không hợp lệ.';
    }
    if (!isLogin && form.phone.trim() && !PHONE_PATTERN.test(form.phone.trim())) {
      nextErr.phone = 'Số điện thoại không hợp lệ (10–11 chữ số).';
    }
    if (form.password.length < 6) {
      nextErr.password = 'Mật khẩu cần tối thiểu 6 ký tự.';
    }
    setErrors(nextErr);
    return Object.keys(nextErr).length === 0;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!validate()) return;

    setSubmitting(true);
    try {
      if (isLogin) {
        const user = await login(form.email.trim(), form.password);
        toast.success(`Chào mừng trở lại, ${user.name || user.email}!`);
        redirectAfterAuth(user);
      } else {
        const user = await register({
          name: form.name.trim(),
          email: form.email.trim(),
          password: form.password,
          ...(form.phone.trim() ? { phone: form.phone.trim() } : {}),
        });
        toast.success(`Đăng ký thành công! Xin chào ${user.name}.`);
        redirectAfterAuth(user);
      }
    } catch (err) {
      toast.error(err.message || 'Xác thực không thành công.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickDemo = async (email, password, roleLabel) => {
    setForm((s) => ({ ...s, email, password }));
    setErrors({});
    setSubmitting(true);
    try {
      const user = await login(email, password);
      toast.success(`Đã đăng nhập tài khoản Demo (${roleLabel})!`);
      redirectAfterAuth(user);
    } catch (err) {
      toast.error(err.message || 'Không thể đăng nhập tài khoản Demo.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-split">
      {/* Left Editorial Column */}
      <div className="auth-editorial">
        <div>
          <Link
            to="/"
            style={{
              fontFamily: 'var(--font-serif)',
              fontSize: '1.6rem',
              letterSpacing: '0.18em',
              color: '#fafaf9',
            }}
          >
            ATELIER
          </Link>
        </div>

        <div>
          <p
            style={{
              fontSize: '0.75rem',
              textTransform: 'uppercase',
              letterSpacing: '0.18em',
              color: '#a8a29e',
              marginBottom: '1rem',
            }}
          >
            Contemporary Minimalist Wardrobe
          </p>
          <blockquote className="auth-editorial__quote">
            “Sự sang trọng đích thực nằm ở chất liệu tự nhiên và đường cắt không chi tiết thừa.”
          </blockquote>
        </div>

        <div style={{ fontSize: '0.8rem', color: '#a8a29e' }}>
          Trải nghiệm mua sắm đồng bộ đa dịch vụ · Giỏ hàng thời gian thực · Thanh toán VNPay &amp; COD
        </div>
      </div>

      {/* Right Form Column */}
      <div className="auth-form-pane">
        <div className="auth-box">
          <div style={{ marginBottom: '1.75rem' }}>
            <h1
              style={{
                fontFamily: 'var(--font-serif)',
                fontSize: '2.15rem',
                fontWeight: 600,
                marginBottom: '0.35rem',
              }}
            >
              {isLogin ? 'Đăng nhập tài khoản' : 'Tạo tài khoản mới'}
            </h1>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
              {isLogin ? (
                <>
                  Chưa là thành viên ATELIER?{' '}
                  <Link
                    to="/register"
                    state={{ from: returnPath }}
                    style={{ color: 'var(--text-primary)', fontWeight: 600, textDecoration: 'underline' }}
                  >
                    Đăng ký ngay
                  </Link>
                </>
              ) : (
                <>
                  Đã có tài khoản?{' '}
                  <Link
                    to="/login"
                    state={{ from: returnPath }}
                    style={{ color: 'var(--text-primary)', fontWeight: 600, textDecoration: 'underline' }}
                  >
                    Đăng nhập tại đây
                  </Link>
                </>
              )}
            </p>
          </div>

          <form className="form-stack" onSubmit={handleSubmit} noValidate>
            {!isLogin && (
              <div className="field">
                <label className="field__label" htmlFor="auth-name">
                  Họ và tên *
                </label>
                <input
                  id="auth-name"
                  className={`input ${errors.name ? 'input--invalid' : ''}`}
                  placeholder="Nguyễn Minh Anh"
                  value={form.name}
                  onChange={(e) => {
                    setForm((s) => ({ ...s, name: e.target.value }));
                    setErrors((er) => ({ ...er, name: '' }));
                  }}
                />
                {errors.name && <span className="field__error">{errors.name}</span>}
              </div>
            )}

            <div className="field">
              <label className="field__label" htmlFor="auth-email">
                Email *
              </label>
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                className={`input ${errors.email ? 'input--invalid' : ''}`}
                placeholder="ban@atelier.vn"
                value={form.email}
                onChange={(e) => {
                  setForm((s) => ({ ...s, email: e.target.value }));
                  setErrors((er) => ({ ...er, email: '' }));
                }}
              />
              {errors.email && <span className="field__error">{errors.email}</span>}
            </div>

            {!isLogin && (
              <div className="field">
                <label className="field__label" htmlFor="auth-phone">
                  Số điện thoại (tùy chọn)
                </label>
                <input
                  id="auth-phone"
                  type="tel"
                  className={`input ${errors.phone ? 'input--invalid' : ''}`}
                  placeholder="0901234567"
                  value={form.phone}
                  onChange={(e) => {
                    setForm((s) => ({ ...s, phone: e.target.value }));
                    setErrors((er) => ({ ...er, phone: '' }));
                  }}
                />
                {errors.phone && <span className="field__error">{errors.phone}</span>}
              </div>
            )}

            <div className="field">
              <label className="field__label" htmlFor="auth-password">
                Mật khẩu *
              </label>
              <div style={{ position: 'relative' }}>
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={isLogin ? 'current-password' : 'new-password'}
                  className={`input ${errors.password ? 'input--invalid' : ''}`}
                  style={{ paddingRight: '2.5rem' }}
                  placeholder="••••••••"
                  value={form.password}
                  onChange={(e) => {
                    setForm((s) => ({ ...s, password: e.target.value }));
                    setErrors((er) => ({ ...er, password: '' }));
                  }}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  style={{
                    position: 'absolute',
                    right: 8,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--text-muted)',
                    padding: 4,
                  }}
                  aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
              {errors.password && <span className="field__error">{errors.password}</span>}
            </div>

            <button
              type="submit"
              className="btn btn--primary btn--lg btn--block btn--editorial"
              disabled={submitting}
            >
              {submitting ? 'Đang xử lý...' : isLogin ? 'Đăng nhập' : 'Tạo tài khoản'}
            </button>
          </form>

          {isLogin && (
            <div className="demo-accounts">
              <div className="demo-accounts__title">Tài khoản Demo nhanh (1-Click)</div>
              <div className="demo-accounts__grid">
                <button
                  type="button"
                  className="btn btn--outline btn--sm"
                  disabled={submitting}
                  onClick={() => handleQuickDemo('customer@shop.com', '123456', 'Khách hàng')}
                  title="customer@shop.com / 123456"
                >
                  <UserCheck size={15} />
                  Khách hàng Demo
                </button>
                <button
                  type="button"
                  className="btn btn--blue btn--sm"
                  disabled={submitting}
                  onClick={() => handleQuickDemo('admin@shop.com', '123456', 'Quản trị viên')}
                  title="admin@shop.com / 123456"
                >
                  <Shield size={15} />
                  Admin Dashboard
                </button>
              </div>
              <div
                style={{
                  fontSize: '0.74rem',
                  color: 'var(--text-muted)',
                  marginTop: '0.5rem',
                  textAlign: 'center',
                }}
              >
                customer@shop.com · admin@shop.com (Mật khẩu: 123456)
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
