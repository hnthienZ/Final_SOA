# BÁO CÁO ĐỒ ÁN CUỐI KỲ

## Xây dựng Hệ thống Bán lẻ Thời trang Trực tuyến theo Kiến trúc Hướng dịch vụ (SOA / Microservices)

**Môn học:** Kiến trúc Hướng Dịch vụ (504070)  
**Trường:** Trường Đại học Tôn Đức Thắng — Khoa Công nghệ Thông tin  
**Học kỳ:** HK1 / 2026–2027

| Họ và tên Sinh viên | MSSV | Mã nhóm BC | Phân công thực hiện |
|---|---|---|---|
| [Điền Họ tên SV1] | [Điền MSSV] | [Điền Mã nhóm] | API Gateway, Identity & Auth, Order & Cart, Hạ tầng Docker |
| [Điền Họ tên SV2] | [Điền MSSV] | [Điền Mã nhóm] | Product & Catalog (MongoDB, Cloudinary), Inventory, RabbitMQ |
| [Điền Họ tên SV3] | [Điền MSSV] | [Điền Mã nhóm] | Payment & Notification (VNPay, SMTP), Storefront & Admin UI, Prometheus/Grafana |

---

## Tóm tắt (Abstract)

Đồ án thiết kế và hiện thực hoàn chỉnh hệ thống thương mại điện tử thời trang **ATELIER** dựa trên kiến trúc **SOA / Microservices**. Hệ thống tách biệt hai ứng dụng giao diện dành cho **Khách hàng (Storefront UI)** và **Quản trị viên (Admin Dashboard)**, giao tiếp duy nhất qua **API Gateway** đứng trước **5 Core Microservices** độc lập: *Identity & Auth*, *Product & Catalog*, *Inventory*, *Order & Cart* và *Payment & Notification*. Hệ thống áp dụng mô hình **Polyglot Persistence (Database-per-Service)** gồm 4 cơ sở dữ liệu PostgreSQL, 1 cơ sở dữ liệu tài liệu MongoDB và bộ nhớ đệm/giỏ hàng tốc độ cao Redis. Về giao tiếp liên dịch vụ, dự án kết hợp **REST API đồng bộ** cho nghiệp vụ kiểm tra giá và giữ chỗ tồn kho tức thời (chống bán vượt tồn bằng khóa dòng giao dịch) với **kiến trúc hướng sự kiện bất đồng bộ qua RabbitMQ** sử dụng **Transactional Outbox, Idempotent Consumer và Dead-Letter Queue (DLQ)**. Hệ thống tích hợp chuẩn chữ ký **HMAC-SHA512 của cổng thanh toán VNPay Sandbox**, lưu trữ ảnh **Cloudinary**, gửi hóa đơn HTML qua **SMTP (Mailpit / Gmail)**, đóng gói hoàn toàn trên **Docker Compose**, hỗ trợ mở truy cập Internet qua **Cloudflare Tunnel / ngrok**, và tích hợp giám sát toàn diện bằng **Prometheus & Grafana**.

---

## 1. Phân tích bài toán và Thiết kế dữ liệu

1. **Bài toán thực tế ngành bán lẻ thời trang:** Một mẫu quần áo có nhiều biến thể kích cỡ (`S, M, L, XL, OS`) và màu sắc; lưu lượng người xem danh mục lớn gấp nhiều lần lưu lượng đặt đơn, trong khi thao tác đặt mua chiếc áo cuối cùng lại đòi hỏi tính nhất quán nghiêm ngặt.
2. **Giải pháp kiến trúc dữ liệu (Polyglot Persistence):**
   - **MongoDB (`product_db`):** Lưu thông tin sản phẩm, chất liệu, bộ ảnh và mảng biến thể linh hoạt, tối ưu tốc độ tìm kiếm và lọc đa tiêu chí.
   - **Redis:** Lưu giỏ hàng theo người dùng (`cart:<userId>`) và cache trạng thái tồn kho khả dụng (`inv:product:<productId>`), giảm tải truy vấn lặp.
   - **PostgreSQL (`auth_db`, `inventory_db`, `order_db`, `payment_db`):** Đảm bảo tính toàn vẹn giao dịch ACID cho tài khoản, giữ chỗ/xuất nhập tồn kho, đơn hàng và đối soát thanh toán.
3. Chi tiết sơ đồ Use Case và **5 sơ đồ ERD độc lập** được trình bày tại [PROJECT_ANALYSIS.md](PROJECT_ANALYSIS.md).

---

## 2. Kiến trúc Microservices và Giao tiếp dịch vụ

### 2.1. Phân định trách nhiệm các thành phần

| Thành phần | Trách nhiệm cốt lõi | Cơ sở dữ liệu / Tích hợp ngoài |
|---|---|---|
| **API Gateway** | Định tuyến `/api/*`, xác thực JWT, kiểm tra khóa tài khoản tức thì, phân quyền `ROLE_USER` / `ROLE_ADMIN`, chặn `/internal/*`, giới hạn tốc độ (Rate Limit) và xuất tài liệu Swagger OpenAPI 3.0. | Hạ tầng không trạng thái |
| **1. Identity & Auth** | Đăng ký, đăng nhập, băm mật khẩu `bcrypt`, quản lý hồ sơ, sổ địa chỉ giao hàng và khóa/mở khóa khách hàng. | PostgreSQL `auth_db` |
| **2. Product & Catalog** | Quản lý danh mục, sản phẩm, bộ lọc facets, upload ảnh sản phẩm và phát sự kiện đồng bộ biến thể mới. | MongoDB `product_db` + Cloudinary |
| **3. Inventory** | Quản lý tồn kho vật lý (`quantity`) và lượng giữ chỗ (`reserved`), phiếu nhập/xuất kho, cảnh báo sắp hết hàng, trừ/hoàn kho tự động. | PostgreSQL `inventory_db` + Redis |
| **4. Order & Cart** | Quản lý giỏ hàng trên Redis, tính phí vận chuyển, điều phối giữ chỗ tồn kho khi tạo đơn, quản lý vòng đời trạng thái đơn và thống kê báo cáo doanh thu. | PostgreSQL `order_db` + Redis |
| **5. Payment & Notification** | Tạo giao dịch thanh toán VNPay Sandbox ký HMAC-SHA512, xác thực Return URL & IPN, đối soát hoàn tiền và gửi email hóa đơn HTML. | PostgreSQL `payment_db` + VNPay + SMTP |

### 2.2. Phối hợp Giao tiếp Đồng bộ & Bất đồng bộ

- **Đồng bộ (REST API):** Khi đặt hàng, `Order Service` đọc giá gốc từ `Product Service` và gọi đồng bộ `/internal/reserve` sang `Inventory Service`. Nếu ghi đơn thất bại sau bước giữ chỗ, `Order Service` gọi `/internal/release` để bù trừ.
- **Bất đồng bộ (RabbitMQ Topic Exchange `fashion.events`):** Khi thanh toán VNPay thành công (`payment.success`) hoặc Admin duyệt/giao/hoàn tất/hủy đơn (`order.confirmed`, `order.shipping`, `order.completed`, `order.cancelled`), các service cập nhật trạng thái thông qua **Transactional Outbox** và xử lý **Idempotent** theo `eventId`. Khi đơn đã duyệt bị hủy, `Inventory Service` tự động cộng trả lại tồn kho vật lý (`ORDER_RETURN`) và `Payment Service` chuyển giao dịch đã thu sang `REFUNDED`.

Chi tiết sơ đồ kiến trúc và Sequence Diagram nằm trong [ARCHITECTURE.md](ARCHITECTURE.md) và [API_CONTRACT.md](API_CONTRACT.md).

---

## 3. Đóng gói, Triển khai Internet và Giám sát Hệ thống

1. **Docker & Docker Compose:** Toàn bộ hệ thống gồm 4 cơ sở dữ liệu/broker, Mailpit SMTP, 6 dịch vụ Node.js (Alpine Linux), Frontend Nginx SPA, Prometheus và Grafana được đóng gói hoàn chỉnh trong `docker-compose.yml` với `healthcheck` và `depends_on` tuần tự, đảm bảo khởi chạy ổn định chỉ bằng một câu lệnh.
2. **Truy cập từ Internet:** Frontend định tuyến API cùng origin qua Nginx reverse proxy (`/api/*`), đi kèm cấu hình sẵn cho cả **Cloudflare Quick Tunnel** (`docker compose --profile internet up -d`) và **ngrok** (`docker compose --profile ngrok up -d`).
3. **Giám sát với Prometheus & Grafana:** Toàn bộ 6 ứng dụng HTTP xuất metrics chuẩn Prometheus tại `/metrics`. Grafana tự động nạp datasource và dashboard **ATELIER Fashion SOA — Microservices & Event Observability**, giám sát đồng thời sức khỏe hạ tầng (RPS, độ trễ P95, tỷ lệ lỗi 5xx, RSS Memory, Event Loop Lag) và thông lượng sự kiện nghiệp vụ (RabbitMQ Publish/Consume, quyết định RBAC tại Gateway, số đơn hàng, email SMTP và SKU sắp hết).

---

## 4. Kiểm thử và Đánh giá theo Rubric

Hệ thống được kiểm chứng bằng bộ kiểm thử tự động `scripts/integration-test.mjs` và `scripts/smoke-test.ps1` (chi tiết tại [TESTING.md](TESTING.md)), bao phủ:
- Kiểm thử phân quyền RBAC (`401`, `403`) và khóa tài khoản tức thì.
- Kiểm thử chống giả mạo chữ ký giao dịch VNPay (`INVALID_SIGNATURE`).
- **Kiểm thử tranh chấp tồn kho đồng thời:** 5 luồng đặt mua cùng lúc chiếc áo cuối cùng — đảm bảo chỉ đúng 1 đơn thành công và 4 luồng nhận `409 OUT_OF_STOCK`.
- Kiểm thử luồng khép kín từ giỏ hàng Redis → VNPay → RabbitMQ tự động duyệt đơn & trừ kho thật → gửi email hóa đơn HTML vào Mailpit → hủy đơn hoàn kho & hoàn tiền.

---

## 5. Kết luận

Đồ án đã hoàn thành trọn vẹn toàn bộ yêu cầu nghiệp vụ, kỹ thuật kiến trúc Microservices, bảo mật phân quyền, chịu lỗi sự kiện, đóng gói triển khai truy cập Internet và giám sát trực quan theo đúng các tiêu chí mức điểm cao nhất của môn học **Kiến trúc Hướng Dịch vụ (504070)**.
