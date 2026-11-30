# Báo Cáo Kiểm Tra & Đối Chiếu Phiếu Chấm Điểm Cuối Kỳ (504070)

> [!IMPORTANT]
> Toàn bộ hệ thống **ATELIER — Fashion E-Commerce SOA / Microservices** đã được xây dựng hoàn chỉnh, khởi chạy thực tế trên Docker Compose, kiểm thử tự động tích hợp (`6/6 PASS`) và kiểm tra trực quan từ đầu đến cuối (Storefront UI, Admin Dashboard, VNPay Sandbox, Mailpit SMTP, Grafana & Prometheus) với **0 lỗi API/mạng**.

---

## 1. Kiểm Tra Các Điều Kiện Giới Hạn Điểm (Mục IV — Phiếu Chấm Điểm)

Phiếu chấm điểm quy định 7 điều kiện trần điểm nghiêm ngặt. Dưới đây là kết quả xác minh từng điều kiện:

| Điều kiện giới hạn điểm trong Rubric | Trần nếu vi phạm | Trạng thái dự án | Bằng chứng xác thực |
|---|---:|---|---|
| Không có sản phẩm có thể khởi chạy và demo | 4.0 | **ĐẠT 100%** | Toàn bộ 14 containers chạy `healthy` qua `docker compose up -d --build`. |
| Chỉ hiện thực Monolithic, không có các microservice thực sự giao tiếp với nhau | 6.5 | **ĐẠT 100%** | 5 Core Services + API Gateway chạy trên 6 containers riêng biệt, giao tiếp qua REST nội bộ & RabbitMQ topic exchange `fashion.events`. |
| Không hiện thực các chức năng nghiệp vụ chính trong phạm vi đồ án | 7.0 | **ĐẠT 100%** | Đầy đủ tất cả chức năng của Customer & Admin theo đúng 6 ảnh đề cương. |
| Không sử dụng Docker/Docker Compose để đóng gói và triển khai | 7.5 | **ĐẠT 100%** | [docker-compose.yml](file:///d:/Final_SOA-main/Final_SOA-main/docker-compose.yml) + 7 `Dockerfile` riêng biệt + persistent volumes + healthchecks. |
| Không tích hợp Prometheus và Grafana để giám sát hệ thống | 8.0 | **ĐẠT 100%** | [prometheus.yml](file:///d:/Final_SOA-main/Final_SOA-main/monitoring/prometheus/prometheus.yml) (`6/6 targets UP`) + Dashboard [fashion-services.json](file:///d:/Final_SOA-main/Final_SOA-main/monitoring/grafana/dashboards/fashion-services.json). |
| Không có sơ đồ kiến trúc Microservices hoặc tài liệu phân tích, thiết kế (Use Case, Database) | 8.0 | **ĐẠT 100%** | Sơ đồ Use Case + **5 ERD độc lập** tại [PROJECT_ANALYSIS.md](file:///d:/Final_SOA-main/Final_SOA-main/docs/PROJECT_ANALYSIS.md); Sơ đồ Kiến trúc & Sequence tại [ARCHITECTURE.md](file:///d:/Final_SOA-main/Final_SOA-main/docs/ARCHITECTURE.md). |
| Không có giải pháp cho phép truy cập hệ thống từ Internet (ngrok hoặc tương đương) | 8.5 | **ĐẠT 100%** | Tích hợp sẵn **Cloudflare Quick Tunnel** (`--profile internet`) và **ngrok** (`--profile ngrok`) trong [docker-compose.yml](file:///d:/Final_SOA-main/Final_SOA-main/docker-compose.yml#L298-L315). |

---

## 2. Đối Chiếu Chi Tiết Thang Điểm 10.0 (Mục II & III — Phiếu Chấm Điểm)

| STT | Tiêu chí chấm điểm | Trọng số | Hiện thực cụ thể trong dự án | Liên kết mã nguồn / Tài liệu |
|---:|---|---:|---|---|
| 1 | **Phân tích và thiết kế hệ thống** | **1.5 đ** | Xác định đầy đủ Use Case cho Customer & Admin; thiết kế **5 sơ đồ ERD độc lập** cho từng service (`auth_db`, `product_db`, `inventory_db`, `order_db`, `payment_db`); định nghĩa bộ API Contract OpenAPI 3.0 & Event JSON. | [PROJECT_ANALYSIS.md](file:///d:/Final_SOA-main/Final_SOA-main/docs/PROJECT_ANALYSIS.md), [API_CONTRACT.md](file:///d:/Final_SOA-main/Final_SOA-main/docs/API_CONTRACT.md), [openapi.js](file:///d:/Final_SOA-main/Final_SOA-main/backend/services/api-gateway/src/openapi.js) |
| 2 | **Kiến trúc Microservices** | **1.5 đ** | Phân rã chuẩn **API Gateway + 5 Core Microservices**; tách luồng đọc sản phẩm tải cao (MongoDB + Redis cache) khỏi luồng giao dịch đơn hàng & tồn kho nhất quán cao (PostgreSQL + RabbitMQ). | [ARCHITECTURE.md](file:///d:/Final_SOA-main/Final_SOA-main/docs/ARCHITECTURE.md), [api-gateway](file:///d:/Final_SOA-main/Final_SOA-main/backend/services/api-gateway/src/index.js) |
| 3 | **Chức năng và nghiệp vụ** | **1.5 đ** | **2 giao diện tách biệt hoàn toàn:**<br/>• **Storefront UI (`/`):** Tìm kiếm, lọc danh mục/size/màu/giá, xem tồn kho thực tế theo biến thể, giỏ hàng Redis, sổ địa chỉ, đặt đơn COD & VNPay Sandbox, theo dõi timeline & hủy đơn `PENDING`, nhận email hóa đơn.<br/>• **Admin SaaS Dashboard (`/admin`):** Biểu đồ doanh thu & KPI, CRUD danh mục & sản phẩm đa biến thể + upload ảnh, phiếu nhập/xuất kho & lịch sử SKU, duyệt/giao/hoàn tất/hủy đơn (tự hoàn kho & hoàn tiền), đối soát thanh toán, khóa khách hàng, nhật ký email. | [StoreLayout.jsx](file:///d:/Final_SOA-main/Final_SOA-main/frontend/src/layouts/StoreLayout.jsx), [AdminLayout.jsx](file:///d:/Final_SOA-main/Final_SOA-main/frontend/src/layouts/AdminLayout.jsx), [AdminDashboardPage.jsx](file:///d:/Final_SOA-main/Final_SOA-main/frontend/src/pages/admin/AdminDashboardPage.jsx) |
| 4 | **Giao tiếp và tích hợp dịch vụ** | **1.0 đ** | • **Đồng bộ REST:** `Order → Product` (xác thực giá gốc), `Order → Inventory` (`reserve`/`release` có khóa `SELECT FOR UPDATE`), `Payment → Order`.<br/>• **Bất đồng bộ RabbitMQ:** Topic exchange `fashion.events` + **Transactional Outbox** + **Idempotent Consumer** + Retry 5 lần & **Dead-Letter Queue (`fashion.events.dlq`)**.<br/>• **Tích hợp bên thứ 3:** **VNPay Sandbox 2.1.0 (HMAC-SHA512)**, **Cloudinary Upload API**, **Nodemailer SMTP (Mailpit / Gmail)**. | [bus.js](file:///d:/Final_SOA-main/Final_SOA-main/backend/shared/bus.js), [outbox.js](file:///d:/Final_SOA-main/Final_SOA-main/backend/shared/outbox.js), [vnpay.js](file:///d:/Final_SOA-main/Final_SOA-main/backend/services/payment-service/src/vnpay.js), [uploader.js](file:///d:/Final_SOA-main/Final_SOA-main/backend/services/product-service/src/uploader.js), [mailer.js](file:///d:/Final_SOA-main/Final_SOA-main/backend/services/payment-service/src/mailer.js) |
| 5 | **Quản lý dữ liệu và bảo mật** | **1.0 đ** | • **Polyglot Database-per-Service:** `auth_db`, `inventory_db`, `order_db`, `payment_db` (PostgreSQL) + `product_db` (MongoDB) + `Redis` (Cart & Stock Cache).<br/>• **Bảo mật nhiều lớp:** JWT (`ROLE_ADMIN` / `ROLE_USER`), Gateway xóa sạch header giả mạo, chặn `/api/admin/*` (`403`) & `/internal/*` (`403`), kiểm tra tài khoản bị khóa tức thời, `INTERNAL_SECRET` cho API liên service, kiểm tra chủ sở hữu đơn. | [api-gateway/src/index.js](file:///d:/Final_SOA-main/Final_SOA-main/backend/services/api-gateway/src/index.js), [auth-service/src/index.js](file:///d:/Final_SOA-main/Final_SOA-main/backend/services/auth-service/src/index.js) |
| 6 | **Đóng gói và triển khai** | **1.0 đ** | Đóng gói toàn bộ hạ tầng + 6 backend containers + Nginx SPA trong `docker-compose.yml`, cấu hình `healthcheck`, `depends_on` và volume bền vững; hỗ trợ truy cập Internet qua Cloudflare Tunnel & ngrok. | [docker-compose.yml](file:///d:/Final_SOA-main/Final_SOA-main/docker-compose.yml), [nginx.conf](file:///d:/Final_SOA-main/Final_SOA-main/frontend/nginx.conf) |
| 7 | **Giám sát hệ thống** | **1.0 đ** | Prometheus thu thập metrics mỗi 15s từ cả 6 HTTP services; Grafana tự động provision dashboard 12 panels gồm cả chỉ số SRE (RPS, P95 latency, 5xx, RSS memory, Event loop lag) lẫn chỉ số nghiệp vụ SOA (RabbitMQ publish/consume, RBAC decisions, đơn hàng, email SMTP, SKU sắp hết). | [metrics.js](file:///d:/Final_SOA-main/Final_SOA-main/backend/shared/metrics.js), [fashion-services.json](file:///d:/Final_SOA-main/Final_SOA-main/monitoring/grafana/dashboards/fashion-services.json) |
| 8 | **Kiểm thử và chất lượng mã nguồn** | **0.5 đ** | Mã nguồn sạch, tách module rõ ràng, có comment giải thích kiến trúc; bộ kiểm thử tự động kiểm tra E2E, RBAC, giả mạo chữ ký VNPay và **tranh chấp tồn kho 5 request đặt mua đồng thời chiếc áo cuối cùng**. | [integration-test.mjs](file:///d:/Final_SOA-main/Final_SOA-main/scripts/integration-test.mjs), [smoke-test.ps1](file:///d:/Final_SOA-main/Final_SOA-main/scripts/smoke-test.ps1), [TESTING.md](file:///d:/Final_SOA-main/Final_SOA-main/docs/TESTING.md) |
| 9 | **Báo cáo, Demo và Hỏi đáp** | **1.0 đ** | Bộ tài liệu báo cáo cuối kỳ đầy đủ, dàn ý 5–8 slide thuyết trình, kịch bản demo trực tiếp từng bước và bộ câu hỏi/đáp án vấn đáp chuyên sâu. | [FINAL_REPORT.md](file:///d:/Final_SOA-main/Final_SOA-main/docs/FINAL_REPORT.md), [FINAL_PRESENTATION.md](file:///d:/Final_SOA-main/Final_SOA-main/docs/FINAL_PRESENTATION.md) |

---

## 3. Đối Chiếu Đề Cương 6 Tuần Trong Ảnh Yêu Cầu

- **Tuần 1 (Phân tích & Thiết kế):** Đã có Use Case 2 vai trò, sơ đồ kiến trúc SOA, 5 ERD riêng biệt, Swagger OpenAPI (`/api/docs`) & Event JSON (`docs/API_CONTRACT.md`).
- **Tuần 2 (Hạ tầng & Auth Service):** Docker Compose ổn định; `Auth Service` đăng ký, đăng nhập, sổ địa chỉ, khóa tài khoản; Gateway chặn chặt `/api/admin/*`.
- **Tuần 3 (Product & Inventory Service):** `Product Service` (MongoDB + upload ảnh Cloudinary/local); `Inventory Service` quản lý tồn theo SKU (`Mã SP + Size + Màu`) + phiếu nhập/xuất kho + Redis cache.
- **Tuần 4 (Order Service & Giỏ hàng):** Giỏ hàng lưu trên Redis; `Order Service` gọi đồng bộ `Inventory Service` giữ hàng chống mua trùng chiếc áo cuối; Admin duyệt/giao/hoàn tất/hủy đơn.
- **Tuần 5 (Payment, RabbitMQ & Notification):** Cổng thanh toán VNPay Sandbox ký `HMAC-SHA512`; RabbitMQ tự động trừ kho thật và gửi email hóa đơn HTML qua SMTP (xem trực tiếp tại `http://localhost:8025`); tự động hoàn trả tồn kho & hoàn tiền khi hủy đơn.
- **Tuần 6 (Giao diện Demo, Kiểm thử & Slide):** Hoàn thiện 2 giao diện chuyên nghiệp tách biệt (Storefront Luxury Retail & Admin SaaS Dashboard); script kiểm thử chịu lỗi & tranh chấp tồn kho; tài liệu Slide + Kịch bản vấn đáp.
