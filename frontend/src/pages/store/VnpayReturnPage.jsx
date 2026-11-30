import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AlertCircle, CheckCircle2, CreditCard, RefreshCw } from 'lucide-react';
import { paymentApi } from '../../api/services.js';
import { useCart } from '../../context/CartContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import Spinner from '../../components/ui/Spinner.jsx';
import { formatMoney } from '../../utils/format.js';

export default function VnpayReturnPage() {
  const location = useLocation();
  const { refresh: refreshCart } = useCart();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [retrying, setRetrying] = useState(false);
  const verifiedRef = useRef('');

  useEffect(() => {
    const qs = location.search;
    if (!qs) {
      setError('Không tìm thấy tham số phản hồi từ cổng thanh toán VNPay.');
      setLoading(false);
      return;
    }

    if (verifiedRef.current === qs) return;
    verifiedRef.current = qs;

    setLoading(true);
    paymentApi
      .verifyVnpayReturn(qs)
      .then((data) => {
        setResult(data);
        refreshCart().catch(() => {});
      })
      .catch((err) => {
        setError(err.message || 'Không thể xác minh chữ ký giao dịch VNPay.');
      })
      .finally(() => setLoading(false));
  }, [location.search, refreshCart]);

  const handleRetryPayment = async () => {
    if (!result?.orderId) return;
    setRetrying(true);
    try {
      const res = await paymentApi.createVnpay(result.orderId);
      if (res?.paymentUrl) {
        window.location.href = res.paymentUrl;
      }
    } catch (err) {
      toast.error(err.message || 'Không thể khởi tạo lại giao dịch VNPay.');
    } finally {
      setRetrying(false);
    }
  };

  if (loading) {
    return <Spinner label="Đang xác thực chữ ký giao dịch VNPay (HMAC-SHA512)..." />;
  }

  const isSuccess = Boolean(result?.success);

  return (
    <div className="container page-section">
      <div className="receipt-card">
        <div
          className={`receipt-card__icon ${
            isSuccess ? 'receipt-card__icon--ok' : 'receipt-card__icon--fail'
          }`}
        >
          {isSuccess ? (
            <CheckCircle2 size={32} aria-hidden="true" />
          ) : (
            <AlertCircle size={32} aria-hidden="true" />
          )}
        </div>

        <h1
          style={{
            fontFamily: 'var(--font-serif)',
            fontSize: '2rem',
            fontWeight: 600,
            marginBottom: '0.4rem',
          }}
        >
          {isSuccess ? 'Thanh toán thành công' : 'Giao dịch chưa hoàn tất'}
        </h1>

        <p style={{ color: 'var(--text-secondary)', fontSize: '0.92rem' }}>
          {error ||
            result?.message ||
            (isSuccess
              ? 'Cảm ơn bạn! Đơn hàng của bạn đã được ghi nhận thanh toán và tự động xác nhận.'
              : 'Giao dịch đã bị hủy hoặc không thành công tại cổng thanh toán VNPay.')}
        </p>

        {result && (
          <div className="receipt-meta">
            {result.orderCode && (
              <div className="summary-row">
                <span>Mã đơn hàng</span>
                <strong className="mono">{result.orderCode}</strong>
              </div>
            )}
            {result.amount !== undefined && (
              <div className="summary-row">
                <span>Số tiền giao dịch</span>
                <strong>{formatMoney(result.amount)}</strong>
              </div>
            )}
            {result.txnRef && (
              <div className="summary-row">
                <span>Mã tham chiếu (TxnRef)</span>
                <span className="mono">{result.txnRef}</span>
              </div>
            )}
            {result.transactionNo && (
              <div className="summary-row">
                <span>Mã giao dịch VNPay</span>
                <span className="mono">{result.transactionNo}</span>
              </div>
            )}
            {result.bankCode && (
              <div className="summary-row">
                <span>Ngân hàng</span>
                <span>{result.bankCode}</span>
              </div>
            )}
            {result.responseCode && (
              <div className="summary-row">
                <span>Mã phản hồi</span>
                <span className="mono">{result.responseCode}</span>
              </div>
            )}
          </div>
        )}

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'center',
            gap: '0.75rem',
            marginTop: '1.5rem',
          }}
        >
          {result?.orderId && (
            <Link to={`/orders/${result.orderId}`} className="btn btn--primary btn--editorial">
              Xem chi tiết đơn hàng
            </Link>
          )}

          {!isSuccess && result?.orderId && (
            <button
              type="button"
              className="btn btn--blue"
              disabled={retrying}
              onClick={handleRetryPayment}
            >
              <CreditCard size={16} aria-hidden="true" />
              {retrying ? 'Đang chuyển hướng...' : 'Thanh toán lại qua VNPay'}
            </button>
          )}

          <Link to="/orders" className="btn btn--outline">
            Danh sách đơn hàng
          </Link>

          <Link to="/shop" className="btn btn--ghost">
            <RefreshCw size={15} aria-hidden="true" />
            Tiếp tục mua sắm
          </Link>
        </div>
      </div>
    </div>
  );
}
