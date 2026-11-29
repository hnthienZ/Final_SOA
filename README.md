# Fashion E-Commerce theo SOA / Microservices

Đồ án môn Kiến trúc Hướng Dịch vụ (504070), xây dựng hệ thống bán lẻ thời trang trực tuyến có hai vai trò Customer/Admin. Backend chia thành năm miền nghiệp vụ độc lập; API Gateway là lớp định tuyến và bảo vệ API, không tính là service nghiệp vụ thứ sáu.

## Đối chiếu rubric

| Tiêu chí | Phần triển khai / tài liệu |
|---|---|
| Phân tích và thiết kế | [Phân tích Use Case, yêu cầu và ERD](docs/PROJECT_ANALYSIS.md) |
| Kiến trúc Microservices | [Sơ đồ service, REST, RabbitMQ và dữ liệu](docs/ARCHITECTURE.md) |
| Chức năng nghiệp vụ | Storefront, checkout COD/VietQR, quản trị sản phẩm, tồn kho, đơn hàng và thanh toán |
| Giao tiếp và tích hợp | REST qua Gateway; event RabbitMQ với transactional outbox và consumer idempotent |
| Dữ liệu và bảo mật | Database-per-service, JWT, RBAC Customer/Admin, kiểm tra quyền sở hữu đơn |
| Đóng gói và triển khai | Docker Compose, healthcheck, volume dữ liệu; có thể publish web ra Internet bằng tunnel/reverse proxy |
| Giám sát | Prometheus scrape metrics từ Gateway và 5 service; Grafana dashboard được provision sẵn |
| Kiểm thử và chất lượng | `scripts/smoke-test.ps1`, kiểm tra cú pháp/build và [kịch bản kiểm thử](docs/TESTING.md) |
| Báo cáo/demo | Tài liệu Use Case, ERD, sequence, hướng dẫn chạy và kịch bản bảo vệ trong `docs/` |

## Kiến trúc và cổng

| Thành phần | Container port | Host port | Dữ liệu |
|---|---:|---:|---|
| Frontend React/Vite + Nginx | 80 | 3010 | — |
| API Gateway | 8000 | 8010 | JWT, RBAC, định tuyến |
| Auth Service | 8001 | Chỉ mạng Docker | PostgreSQL `auth_db` |
| Product & Catalog Service | 8002 | Chỉ mạng Docker | MongoDB `product_db` |
| Inventory Service | 8003 | Chỉ mạng Docker | PostgreSQL `inventory_db` |
| Order & Cart Service | 8004 | Chỉ mạng Docker | PostgreSQL `order_db`, Redis cho cart |
| Payment & Notification Service | 8006 | Chỉ mạng Docker | PostgreSQL `payment_db` |
| RabbitMQ Management | 15672 | 15672 | Message broker |
| Prometheus | 9090 | 9091 | Metrics, retention 7 ngày |
| Grafana | 3000 | 3001 | Dashboard và cấu hình |

## Chạy bằng Docker Desktop

Mở Docker Desktop ở chế độ Linux containers. Trong PowerShell tại thư mục chứa `docker-compose.yml`:

```powershell
docker compose up -d --build
docker compose ps
```

Compose chờ database/broker khỏe, service khỏe rồi mới bật Gateway và Frontend. `db-bootstrap` là tác vụ chạy một lần; trạng thái `Exited (0)` là bình thường.

- Website: <http://localhost:3010>
- API health: <http://localhost:8010/health>
- API docs: <http://localhost:8010/docs>
- Prometheus: <http://localhost:9091/targets>
- Grafana: <http://localhost:3001> (user `admin`, mật khẩu mặc định local `atelier_local_admin`)
- RabbitMQ: <http://localhost:15672> (user `shop`, mật khẩu `shop_secret`)

### Chia sẻ web tạm thời qua Internet

Frontend gọi API cùng origin qua Nginx, nên đường dẫn public vẫn dùng được mà không cần trỏ trình duyệt của người xem về localhost của máy chủ. Để mở Cloudflare Quick Tunnel:

```powershell
docker compose --profile internet up -d --build
docker compose logs -f cloudflared
```

Chờ log `cloudflared` hiện URL `https://....trycloudflare.com`, rồi gửi URL đó cho người xem. Quick Tunnel là đường dẫn tạm thời, có thể đổi sau khi khởi động lại. Không nhập dữ liệu cá nhân/thanh toán thật; tài khoản demo và secret mặc định chỉ phù hợp trình diễn. Tắt tunnel bằng `docker compose stop cloudflared`.

Tài khoản demo: `customer@shop.com` / `123456`, `admin@shop.com` / `123456`.

Muốn cấu hình mật khẩu Grafana hoặc tài khoản VietQR, tạo file `.env` từ mẫu rồi chỉnh các giá trị cần dùng:

```powershell
Copy-Item .env.example .env
notepad .env
```

Đổi mật khẩu Grafana trước khi dùng chung máy hoặc mở truy cập mạng. Các credential còn lại trong Compose chỉ dành cho demo local.

Chạy smoke check chỉ đọc API:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\smoke-test.ps1
```

Build lại phần đã sửa:

```powershell
docker compose up -d --build frontend api-gateway auth-service product-service inventory-service order-service payment-service
```

Dừng container nhưng giữ dữ liệu:

```powershell
docker compose down
```

Không thêm `-v` nếu cần giữ dữ liệu volume.

## Dữ liệu và thanh toán

PostgreSQL chạy trong container `postgres`; các database nghiệp vụ là `auth_db`, `inventory_db`, `order_db`, `payment_db`. MongoDB lưu catalog trong `product_db`; Redis lưu cart theo user. Dữ liệu được giữ bằng volume Compose `pgdata`, `mongodata`, `redisdata`; metrics/dashboard dùng `promdata`, `grafanadata`.

Checkout nhận thông tin người nhận tại thời điểm đặt hàng, tạo COD hoặc VietQR theo tổng tiền do Order Service tính. VietQR cần tự điền `VIETQR_BANK_BIN`, `VIETQR_ACCOUNT_NO`, `VIETQR_ACCOUNT_NAME` theo `.env.example`. Xác nhận đã chuyển khoản hiện là thao tác demo thủ công; hệ thống chưa nhận webhook ngân hàng và không được trình bày như cổng thanh toán production.

Notification được lưu trong `payment_db` và in log; chưa gửi email thật. Đây là giới hạn được ghi rõ để phần báo cáo phản ánh đúng triển khai.

## Tài liệu đồ án

- [Phân tích yêu cầu, Use Case và ERD](docs/PROJECT_ANALYSIS.md)
- [Kiến trúc, ranh giới service và luồng tích hợp](docs/ARCHITECTURE.md)
- [Báo cáo đồ án cuối kỳ](docs/FINAL_REPORT.md)
- [Kiểm thử, smoke test và demo](docs/TESTING.md)
- [Báo cáo cuối kỳ, lời trình bày, flow demo và câu hỏi phản biện](docs/FINAL_PRESENTATION.md)
- Dashboard Grafana: `monitoring/grafana/dashboards/fashion-services.json`
