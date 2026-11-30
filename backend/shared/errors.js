'use strict';

/** Lỗi nghiệp vụ mang mã HTTP; error middleware sẽ chuyển thành JSON `{ error, code }`. */
class HttpError extends Error {
  constructor(status, message, code, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const badRequest = (message, code = 'BAD_REQUEST', details) => new HttpError(400, message, code, details);
const unauthorized = (message = 'Bạn cần đăng nhập', code = 'UNAUTHORIZED') => new HttpError(401, message, code);
const forbidden = (message = 'Bạn không có quyền thực hiện thao tác này', code = 'FORBIDDEN') => new HttpError(403, message, code);
const notFound = (message = 'Không tìm thấy dữ liệu', code = 'NOT_FOUND') => new HttpError(404, message, code);
const conflict = (message, code = 'CONFLICT', details) => new HttpError(409, message, code, details);
const unavailable = (message = 'Dịch vụ phụ thuộc tạm thời không khả dụng', code = 'SERVICE_UNAVAILABLE') =>
  new HttpError(503, message, code);

module.exports = { HttpError, badRequest, unauthorized, forbidden, notFound, conflict, unavailable };
