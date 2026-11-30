# Tài Liệu Kiểm Thử và Đảm Bảo Chất Lượng

## 1. Bộ kiểm thử tự động tích hợp (`scripts/integration-test.mjs`)

Dự án đi kèm bộ kiểm thử tự động viết bằng `node:test` (không cần cài thêm thư viện ngoài), kiểm tra toàn diện 6 nhóm kịch bản thực tế trên hệ thống Docker Compose đang chạy:

```powershell
# Chạy toàn bộ smoke check + integration test suite
powershell -ExecutionPolicy Bypass -File .\scripts\smoke-test.ps1

# Hoặc chạy riêng bộ integration test chi tiết
node .\scripts\integration-test.mjs
```

### Danh sách kịch bản tự động được xác minh

| STT | Kịch bản kiểm thử | Kỳ vọng |
|---:|---|---|
| 1 | **Healthcheck & OpenAPI 3.0** | `/api/health` trả `200 UP` cho đủ 5 microservices; `/api/openapi.json`, `/api/docs` và Frontend SPA `/` phản hồi `200`. |
| 2 | **Bảo mật JWT & RBAC tại Gateway** | Chưa đăng nhập gọi `/api/cart` → `401`; gọi `/api/internal/*` → `403`; tài khoản `CUSTOMER` gọi `/api/admin/*` → `403`. |
| 3 | **Upload ảnh & Đồng bộ Catalog → Inventory** | Admin upload file PNG qua `multipart/form-data` (`/api/admin/uploads`), tạo sản phẩm mới, sự kiện `catalog.product.upserted` qua RabbitMQ tự khởi tạo dòng SKU bên `inventory_db`, sau đó lập phiếu nhập kho. |
| 4 | **Tranh chấp tồn kho đồng thời (Race Condition)** | Với SKU chỉ còn đúng **1 chiếc**, bắn đồng thời **5 request đặt hàng song song (`Promise.all`)**: chỉ đúng **1 đơn thành công (`201`)**, **4 request nhận `409 OUT_OF_STOCK`**, tồn kho không bao giờ âm. Sau đó khách hủy đơn → tồn khả dụng tự về lại `1`. |
| 5 | **Luồng VNPay HMAC-SHA512 + RabbitMQ + SMTP Email + Hoàn kho** | Thêm giỏ Redis → Đặt đơn VNPay → Tạo URL ký `HMAC-SHA512` → Kiểm tra sửa số tiền giả mạo bị chặn `400 INVALID_SIGNATURE` → Xác nhận thanh toán hợp lệ → Order tự chuyển `CONFIRMED` & `PAID` → Inventory tự trừ kho thật → Mailpit nhận được email hóa đơn HTML → Admin hủy đơn → Inventory hoàn kho thật + Payment chuyển `REFUNDED`. |
| 6 | **Khóa tài khoản tức thì & Giám sát Prometheus** | Admin khóa tài khoản khách hàng → request tiếp theo bằng token cũ bị chặn ngay với `403 ACCOUNT_LOCKED`; Prometheus scrape đủ `6/6` service targets ở trạng thái `UP`. |

---

## 2. Kiểm tra Cú pháp, Build Frontend & Cấu hình Docker

```powershell
# 1. Kiểm tra cú pháp toàn bộ mã nguồn Backend
Get-ChildItem backend -Recurse -Filter *.js | Where-Object { $_.FullName -notmatch 'node_modules' } | ForEach-Object { node --check $_.FullName }

# 2. Kiểm tra build production Frontend
cd frontend
npm run build
cd ..

# 3. Kiểm tra cấu hình Docker Compose (bao gồm các profile internet & ngrok)
docker compose config --quiet
docker compose --profile internet config --quiet
docker compose --profile ngrok config --quiet
```

---

## 3. Kịch bản kiểm thử chịu lỗi (Fault-Tolerance Demo)

Dùng khi giảng viên yêu cầu chứng minh **Transactional Outbox** khi Message Broker gặp sự cố:

1. Tạm dừng RabbitMQ:
   ```powershell
   docker compose stop rabbitmq
   ```
2. Đăng nhập Customer trên Storefront và đặt một đơn hàng COD (hoặc Admin bấm **Duyệt đơn**):
   - Giao dịch đặt hàng / duyệt đơn **vẫn thành công ngay lập tức** vì trạng thái đơn và sự kiện đã được lưu an toàn vào bảng `outbox` của `order_db`.
3. Khởi động lại RabbitMQ:
   ```powershell
   docker compose start rabbitmq
   ```
4. Trong vòng vài giây sau khi RabbitMQ phục hồi:
   - Tiến trình `Outbox Dispatcher` tự động đẩy sự kiện tồn đọng lên exchange `fashion.events`.
   - `Inventory Service` tự động trừ kho thật và `Payment & Notification Service` gửi email hóa đơn vào Mailpit (<http://localhost:8025>).
