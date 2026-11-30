# ATELIER — Hệ Thống Bán Lẻ Thời Trang Trực Tuyến (SOA / Microservices)

Đồ án cuối kỳ môn **Kiến trúc Hướng Dịch vụ (504070)** — Khoa Công nghệ Thông tin, Trường Đại học Tôn Đức Thắng.

Hệ thống xây dựng nền tảng thương mại điện tử thời trang tách biệt **2 giao diện độc lập** (**Storefront UI** cho Khách hàng & **Admin Dashboard** cho Quản trị viên), đứng sau **API Gateway** và phân rã thành **5 Core Microservices** sở hữu cơ sở dữ liệu riêng (**Database-per-Service**), kết hợp **giao tiếp đồng bộ (REST API)** và **giao tiếp bất đồng bộ (Event-Driven qua RabbitMQ)** cùng bộ giải pháp nâng cao: **Transactional Outbox, Idempotent Consumer, Dead-Letter Queue (DLQ), Redis Cart & Stock Cache, VNPay Sandbox (HMAC-SHA512), VietQR, Cloudinary Upload, SMTP Email (Gmail SMTP / Mailpit) và Prometheus + Grafana Observability**.

---

## 1. Bảng đối chiếu Phiếu chấm điểm (Rubric 10/10)

| Tiêu chí đánh giá | Điểm | Hiện thực trong dự án |
|---|---:|---|
| **Phân tích & thiết kế hệ thống** | 1.5 | Use Case đầy đủ cho Customer & Admin; **ERD độc lập cho từng microservice** trong [docs/PROJECT_ANALYSIS.md](docs/PROJECT_ANALYSIS.md); tài liệu đặc tả [docs/API_CONTRACT.md](docs/API_CONTRACT.md) & Swagger UI (`/api/docs`). |
| **Kiến trúc Microservices** | 1.5 | API Gateway + 5 Core Services độc lập (`auth`, `product`, `inventory`, `order`, `payment`), tách luồng đọc catalog tải cao (MongoDB + Redis cache) khỏi luồng giao dịch đơn/kho nhất quán cao (PostgreSQL `SELECT FOR UPDATE` + RabbitMQ). Chi tiết tại [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). |
| **Chức năng & nghiệp vụ** | 1.5 | **Customer:** Đăng ký/đăng nhập, sổ địa chỉ, lọc size/màu/giá/danh mục, xem tồn kho thực tế theo SKU, giỏ hàng Redis, đặt hàng COD & VNPay Sandbox / QR, hủy đơn `PENDING`, nhận email hóa đơn. **Admin:** CRUD danh mục & sản phẩm (nhiều biến thể + upload ảnh), phiếu nhập/xuất kho & lịch sử kho, duyệt/giao/hoàn tất/hủy đơn (tự động hoàn kho & hoàn tiền), khóa khách hàng, đối soát thanh toán, báo cáo doanh thu. |
| **Giao tiếp & tích hợp dịch vụ** | 1.0 | Đồng bộ REST (`Order → Product`, `Order → Inventory reserve/release`, `Payment → Order`); bất đồng bộ RabbitMQ topic exchange `fashion.events` (Transactional Outbox + Retry + DLQ); tích hợp ngoài **VNPay 2.1.0 HMAC-SHA512**, **VietQR**, **Cloudinary REST Upload**, **SMTP Nodemailer (Gmail SMTP / Mailpit)**. |
| **Quản lý dữ liệu & bảo mật** | 1.0 | Polyglot Persistence: 4 PostgreSQL DB (`auth_db`, `inventory_db`, `order_db`, `payment_db`) + MongoDB (`product_db`) + Redis; JWT (`ROLE_USER` / `ROLE_ADMIN`), Gateway chặn `/api/admin/*` và `/internal/*`, kiểm tra khóa tài khoản tức thì, kiểm tra chủ sở hữu đơn hàng. |
| **Đóng gói & triển khai** | 1.0 | `docker-compose.yml` đóng gói toàn bộ hạ tầng + 6 Node services + Nginx SPA với `healthcheck`, thứ tự `depends_on` và persistent volumes; hỗ trợ truy cập Internet qua **Cloudflare Quick Tunnel** (`--profile internet`) hoặc **ngrok** (`--profile ngrok`). |
| **Giám sát hệ thống** | 1.0 | Toàn bộ 6 HTTP apps xuất `/metrics` chuẩn Prometheus; **Grafana Dashboard** được provision tự động theo dõi cả chỉ số hạ tầng (RPS, P95 latency, 5xx, RSS memory, event loop lag) lẫn chỉ số nghiệp vụ/SOA (RabbitMQ events, Gateway RBAC, đơn hàng, email, SKU sắp hết). |
| **Kiểm thử & chất lượng mã** | 0.5 | Mã nguồn phân tách module rõ ràng (`backend/shared`, `services/*/src`, `frontend/src/{api,context,components,layouts,pages}`); bộ test tự động `scripts/integration-test.mjs` & `scripts/smoke-test.ps1` kiểm thử E2E, RBAC, chữ ký VNPay và **tranh chấp tồn kho 5 luồng đồng thời**. |
| **Báo cáo, Demo & Hỏi đáp** | 1.0 | Báo cáo hoàn chỉnh [docs/FINAL_REPORT.md](docs/FINAL_REPORT.md), đối chiếu rubric [docs/RUBRIC_AUDIT.md](docs/RUBRIC_AUDIT.md), nội dung slide & kịch bản demo/vấn đáp chi tiết [docs/FINAL_PRESENTATION.md](docs/FINAL_PRESENTATION.md). |

---

## 2. Kiến trúc cổng & Thành phần hệ thống

| Thành phần | Container Port | Host Port | Cơ sở dữ liệu / Vai trò |
|---|---:|---:|---|
| **Frontend (Storefront + Admin UI)** | 80 | `3010` | React Router SPA + Nginx reverse proxy `/api/*` |
| **API Gateway** | 8000 | `8010` | Định tuyến, JWT, RBAC (`ROLE_ADMIN`/`ROLE_USER`), Rate limit, Swagger `/api/docs` |
| **Identity & Auth Service** | 8001 | Nội bộ Docker | PostgreSQL `auth_db` (`users`, `user_addresses`) |
| **Product & Catalog Service** | 8002 | Nội bộ Docker | MongoDB `product_db` (`categories`, `products`) + Cloudinary / Volume `/data/uploads` |
| **Inventory Service** | 8003 | Nội bộ Docker | PostgreSQL `inventory_db` (`stock`, `stock_reservations`, `inventory_movements`) + Redis cache |
| **Order & Cart Service** | 8004 | Nội bộ Docker | PostgreSQL `order_db` (`orders`, `order_items`, `order_status_history`, `outbox`) + Redis cart |
| **Payment & Notification Service** | 8006 | Nội bộ Docker | PostgreSQL `payment_db` (`payments`, `notifications`, `outbox`) + VNPay + VietQR + Nodemailer |
| **RabbitMQ Broker & Management** | 5672 / 15672 | `5672` / `15672` | Topic exchange `fashion.events` + Dead-letter queue `fashion.events.dlq` |
| **Mailpit (SMTP & Web Inbox)** | 1025 / 8025 | `8025` | Nhận & hiển thị trực quan email hóa đơn HTML khi chưa gắn Gmail SMTP |
| **Prometheus** | 9090 | `9091` | Thu thập metrics định kỳ 15s từ 6 HTTP services |
| **Grafana** | 3000 | `3001` | Dashboard giám sát tự động `ATELIER Fashion SOA` |

---

## 3. Hướng dẫn khởi chạy nhanh (Chế độ mặc định — Chạy ngay không cần cấu hình)

1. Mở ứng dụng **Docker Desktop** trên máy tính, đợi báo **Engine running** (đèn xanh).
2. Mở **PowerShell** (hoặc Terminal trong VS Code) tại thư mục dự án:
   ```powershell
   cd D:\Final_SOA-main\Final_SOA-main
   ```
3. Build và khởi chạy toàn bộ hệ thống:
   ```powershell
   docker compose up -d --build
   docker compose ps
   ```
   *(Lưu ý: Dòng `db-bootstrap` có trạng thái `Exited (0)` là bình thường vì là container chạy 1 lần lúc khởi tạo 4 database).*

### Đường dẫn truy cập & Tài khoản Demo
- **Trang mua sắm Khách hàng (Storefront):** <http://localhost:3010> — Tài khoản: `customer@shop.com` / `123456`
- **Trang Quản trị viên (Admin Dashboard):** <http://localhost:3010/admin> — Tài khoản: `admin@shop.com` / `123456`
- **Hộp thư xem Email hóa đơn Local (Mailpit):** <http://localhost:8025>
- **Tài liệu API Swagger (OpenAPI 3.0):** <http://localhost:8010/api/docs>
- **Grafana Dashboard:** <http://localhost:3001> (`admin` / `atelier_local_admin`)
- **Prometheus Targets (`6/6 UP`):** <http://localhost:9091/targets>
- **RabbitMQ Management:** <http://localhost:15672> (`shop` / `shop_secret`)

---

## 4. Hướng Dẫn Setup Chi Tiết Dịch Vụ Bên Thứ 3 (Gmail SMTP, VNPay Sandbox, Mã QR VietQR, Cloudinary)

> **Giải thích cơ chế:** Hệ thống được thiết kế **2 chế độ linh hoạt**:
> - **Khi chưa tạo file `.env`:** Hệ thống tự động dùng **Cổng VNPay Sandbox & QR tích hợp sẵn** (ký chữ ký `HMAC-SHA512` thật), gửi email vào hộp thư **Mailpit (`http://localhost:8025`)** và lưu ảnh vào Docker Volume để bất kỳ thành viên nào trong nhóm kéo code về gõ `docker compose up -d --build` là chạy được ngay.
> - **Khi muốn kết nối dịch vụ thật (nhận mail vào hộp thư Gmail thật, chuyển sang website `sandbox.vnpayment.vn`, tạo mã QR tài khoản ngân hàng của mình, lưu ảnh lên Cloudinary):** Làm đúng theo từng bước dưới đây.

### Bước khởi đầu chung: Tạo file `.env`
Mở PowerShell tại thư mục gốc dự án và chạy:
```powershell
Copy-Item .env.example .env
notepad .env
```
Sau đó điền phần bạn muốn cấu hình theo hướng dẫn 4.1 → 4.4 bên dưới, lưu file `.env` lại rồi chạy `docker compose up -d` để áp dụng!

---

### 4.1. Cấu hình Gmail SMTP để gửi Email hóa đơn thật vào hộp thư Gmail

Google **không cho phép** dùng mật khẩu đăng nhập Gmail thông thường cho SMTP mà bắt buộc tạo **Mật khẩu ứng dụng (App Password) 16 ký tự**. Cách lấy trong 1 phút:

1. Đăng nhập tài khoản Gmail của bạn tại <https://myaccount.google.com/security>.
2. Bật **Xác minh 2 bước (2-Step Verification)** nếu tài khoản chưa bật.
3. Truy cập trực tiếp trang tạo Mật khẩu ứng dụng: <https://myaccount.google.com/apppasswords>.
4. Tại ô **Tên ứng dụng (App name)**, gõ `ATELIER SOA` rồi bấm **Tạo (Create)**.
5. Google sẽ hiện ra một bảng chứa **16 chữ cái** (ví dụ: `abcd efgh ijkl mnop`). Hãy copy mã này.
6. Mở file `.env`, sửa phần SMTP thành như sau:
   ```env
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=587
   SMTP_USER=email_cua_ban@gmail.com
   SMTP_PASS=abcd efgh ijkl mnop
   SMTP_FROM="ATELIER Fashion <email_cua_ban@gmail.com>"
   SMTP_DEMO_REDIRECT=email_nhan_demo_cua_ban@gmail.com
   ```
   *(Hệ thống đã tự động xử lý bỏ khoảng trắng trong `SMTP_PASS`. Biến `SMTP_DEMO_REDIRECT` giúp ngay cả khi bạn bấm đăng nhập nhanh bằng tài khoản mẫu `customer@shop.com`, hóa đơn vẫn được gửi thẳng về Gmail thật của bạn thay vì bị lỗi tên miền `@shop.com` không tồn tại!).*
7. Áp dụng cấu hình:
   ```powershell
   docker compose up -d payment-service
   ```
8. **Cách kiểm tra gửi Gmail thật ngay lập tức:**
   - Đăng nhập Admin tại <http://localhost:3010/admin> (`admin@shop.com` / `123456`) → vào menu **Nhật ký Email (`/admin/notifications`)**.
   - Góc trên bên phải có ô **"Nhập Gmail để gửi mail test..."** → nhập Gmail bất kỳ rồi bấm **Gửi Email Test** → Mở hộp thư Gmail trên điện thoại/web sẽ nhận được email `[ATELIER] Kiểm tra kết nối gửi Email SMTP thành công` ngay lập tức!
   - Hoặc ra Storefront bấm **Đăng ký** một tài khoản khách hàng bằng chính email thật của bạn rồi đặt hàng để nhận trọn bộ hóa đơn HTML.

---

### 4.2. Cấu hình Cổng thanh toán VNPay Sandbox chính thức (`sandbox.vnpayment.vn`)

Nếu muốn trình duyệt chuyển hướng sang website `https://sandbox.vnpayment.vn/paymentv2/vpcpay.html` của VNPay thay vì màn hình giả lập nội bộ:

1. Truy cập trang đăng ký tài khoản test của VNPay: <https://sandbox.vnpayment.vn/devreg/>.
2. Điền Họ tên, **Email thật của bạn**, Số điện thoại, chọn loại hình Website TMĐT rồi bấm **Đăng ký**.
3. Mở hộp thư Email bạn vừa đăng ký, tìm email từ **VNPAY Sandbox** sẽ có 2 thông số quan trọng:
   - `vnp_TmnCode` (Mã Website, gồm 8 ký tự in hoa, ví dụ: `CGXZLS0Z`)
   - `vnp_HashSecret` (Chuỗi bí mật tạo chữ ký `HMAC-SHA512`, gồm 32 ký tự)
4. Mở file `.env` và dán 2 mã đó vào:
   ```env
   VNPAY_TMN_CODE=MA_8_KY_TU_CUA_BAN
   VNPAY_HASH_SECRET=CHUOI_BI_MAT_32_KY_TU_CUA_BAN
   VNPAY_URL=https://sandbox.vnpayment.vn/paymentv2/vpcpay.html
   ```
5. Chạy lệnh cập nhật container:
   ```powershell
   docker compose up -d payment-service
   ```
6. **Bộ thông tin Thẻ ATM Test chính thức của VNPay để nhập khi thanh toán trên `sandbox.vnpayment.vn`:**
   - **Ngân hàng:** Chọn **NCB**
   - **Số thẻ:** `9704198526191432198`
   - **Tên chủ thẻ:** `NGUYEN VAN A`
   - **Ngày phát hành:** `07/15`
   - **Mật khẩu OTP:** `123456`

*(Mẹo: Nếu muốn quay về lại cổng VNPay Sandbox & QR nội bộ cho nhanh khi thuyết trình không có mạng ổn định, chỉ cần xóa trống `VNPAY_TMN_CODE=` và `VNPAY_HASH_SECRET=` rồi chạy lại `docker compose up -d payment-service`).*

---

### 4.3. Cấu hình tạo Mã QR Ngân hàng (VietQR) mang tên & số tài khoản của bạn

Ở màn hình cổng thanh toán nội bộ (khi chọn kênh **Quét mã QR / VNPAYQR**), hệ thống tự động sinh ảnh mã **VietQR** điền sẵn **đúng số tiền đơn hàng** và **nội dung chuyển khoản `ATELIER <Mã đơn>`**.

Nếu muốn mã QR hiển thị **đúng Số tài khoản và Tên của bạn** (quét bằng App Ngân hàng trên điện thoại hiện đúng tên thật của bạn):

1. Tra **Mã BIN 6 số** của ngân hàng bạn đang dùng:
   | Ngân hàng | Mã `VIETQR_BANK_BIN` | Ngân hàng | Mã `VIETQR_BANK_BIN` |
   |---|---:|---|---:|
   | **MBBank** | `970422` | **ACB** | `970416` |
   | **Vietcombank** | `970436` | **VPBank** | `970432` |
   | **Techcombank** | `970407` | **TPBank** | `970423` |
   | **BIDV** | `970418` | **Sacombank** | `970403` |
   | **VietinBank** | `970415` | **Agribank** | `970405` |

2. Điền vào file `.env` (viết tên chủ tài khoản **IN HOA KHÔNG DẤU**):
   ```env
   VIETQR_BANK_BIN=970422
   VIETQR_ACCOUNT_NO=0909123456
   VIETQR_ACCOUNT_NAME=NGUYEN VAN A
   ```
3. Cập nhật container:
   ```powershell
   docker compose up -d payment-service
   ```
4. Khi đặt hàng chọn **VNPay → Quét mã VNPAY-QR** (hoặc chuyển sang tab **Quét mã QR (VietQR)** trên màn hình thanh toán), mã QR ngân hàng thật của bạn sẽ hiện ra với số tiền khớp chính xác đơn hàng!

---

### 4.4. Cấu hình Cloudinary để Upload ảnh sản phẩm lên Cloud

Mặc định khi Admin bấm **Tải ảnh từ máy** trong mục **Quản lý sản phẩm**, ảnh được lưu vào Docker volume `/data/uploads`. Nếu muốn đẩy thẳng ảnh lên đám mây **Cloudinary**:

1. Đăng ký tài khoản miễn phí tại <https://cloudinary.com/users/register_free>.
2. Đăng nhập vào Dashboard tại <https://console.cloudinary.com/> → bấm nút **View API Keys** (hoặc mục **Settings → API Keys**).
3. Copy 3 thông số `Cloud Name`, `API Key`, `API Secret` dán vào `.env`:
   ```env
   CLOUDINARY_CLOUD_NAME=ten_cloud_cua_ban
   CLOUDINARY_API_KEY=123456789012345
   CLOUDINARY_API_SECRET=chuoi_api_secret_cua_ban
   ```
4. Cập nhật container:
   ```powershell
   docker compose up -d product-service
   ```
5. Vào `/admin/products` thêm/sửa sản phẩm và upload ảnh → API trả về link `https://res.cloudinary.com/...` trực tiếp từ Cloudinary!

---

## 5. Mở đường dẫn truy cập hệ thống từ Internet (Cloudflare Tunnel / ngrok)

**Cách 1 — Cloudflare Quick Tunnel (Miễn phí, không cần tạo tài khoản):**
```powershell
docker compose --profile internet up -d
docker compose logs -f cloudflared
```
Copy đường link `https://xxxx-xxxx.trycloudflare.com` trong log để mở trên điện thoại hoặc máy khác qua 4G/Wi-Fi bất kỳ. Tắt bằng `docker compose stop cloudflared`.

**Cách 2 — ngrok (Khi đã đăng ký tài khoản tại <https://dashboard.ngrok.com/get-started/your-authtoken>):**
1. Dán `NGROK_AUTHTOKEN=...` vào file `.env`.
2. Chạy `docker compose --profile ngrok up -d` và mở <http://localhost:4040> để lấy public URL.

---

## 6. Chạy kiểm thử tự động & Quản lý hệ thống hằng ngày

```powershell
# Chạy toàn bộ Smoke Test + Integration Test (RBAC, VNPay HMAC-SHA512, 5 luồng tranh chấp tồn kho...)
powershell -ExecutionPolicy Bypass -File .\scripts\smoke-test.ps1

# Tạm dừng hệ thống khi nghỉ (GIỮ NGUYÊN dữ liệu database)
docker compose stop

# Bật lại nhanh (chỉ mất ~5 giây)
docker compose start

# Build lại nếu có chỉnh sửa code
docker compose up -d --build

# Xóa toàn bộ dữ liệu để làm sạch về ban đầu
docker compose down -v
```

---

## 7. Danh mục tài liệu thiết kế & báo cáo trong thư mục `docs/`

- [Phân tích yêu cầu, Use Case & 5 sơ đồ ERD độc lập](docs/PROJECT_ANALYSIS.md)
- [Kiến trúc tổng thể SOA, Sequence Diagram & Cơ chế chịu lỗi](docs/ARCHITECTURE.md)
- [Đặc tả API Contract & Event JSON](docs/API_CONTRACT.md)
- [Tài liệu Kiểm thử chức năng, bảo mật & chịu lỗi](docs/TESTING.md)
- [Báo cáo đối chiếu chi tiết Phiếu chấm điểm cuối kỳ (10/10)](docs/RUBRIC_AUDIT.md)
- [Báo cáo đồ án cuối kỳ hoàn chỉnh](docs/FINAL_REPORT.md)
- [Nội dung Slide thuyết trình, Kịch bản Demo & Câu hỏi vấn đáp](docs/FINAL_PRESENTATION.md)
