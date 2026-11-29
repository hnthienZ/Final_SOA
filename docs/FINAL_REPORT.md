# BÁO CÁO ĐỒ ÁN CUỐI KỲ

## Xây dựng hệ thống bán lẻ thời trang trực tuyến theo kiến trúc hướng dịch vụ

**Môn học:** Kiến trúc Hướng Dịch vụ (504070)  
**Trường:** Trường Đại học Tôn Đức Thắng — Khoa Công nghệ Thông tin  
**Học kỳ:** HK1 / 2026–2027

| Thành viên | MSSV | Mã nhóm | Phần việc |
|---|---|---|---|
| [Điền họ tên SV1] | [Điền MSSV] | [Điền mã nhóm] | [Điền phần việc] |
| [Điền họ tên SV2] | [Điền MSSV] | [Điền mã nhóm] | [Điền phần việc] |
| [Điền họ tên SV3] | [Điền MSSV] | [Điền mã nhóm] | [Điền phần việc] |

> Trước khi nộp, thay các ô trong ngoặc vuông, bổ sung ảnh chụp màn hình từ lần chạy demo và chuyển Markdown sang định dạng giảng viên yêu cầu.

## Tóm tắt

Đồ án xây dựng cửa hàng thời trang trực tuyến có hai vai trò Customer và Admin, tập trung minh họa các nguyên tắc SOA/Microservices. Hệ thống gồm API Gateway và năm service nghiệp vụ: Auth, Product & Catalog, Inventory, Order & Cart, Payment & Notification. Mỗi miền sở hữu cơ sở dữ liệu riêng; các service trao đổi đồng bộ qua REST và bất đồng bộ qua RabbitMQ. Luồng checkout xác minh sản phẩm, giá và giữ chỗ tồn kho trước khi tạo đơn. Luồng xử lý đơn sử dụng transactional outbox, message bền vững và consumer idempotent. Docker Compose đóng gói ứng dụng cùng PostgreSQL, MongoDB, Redis, RabbitMQ, Prometheus và Grafana. Thanh toán VietQR và hóa đơn được mô phỏng; xác nhận thanh toán là thao tác thủ công, chưa có webhook ngân hàng hoặc gửi email thật.

**Từ khóa:** SOA, Microservices, Database-per-Service, REST, RabbitMQ, transactional outbox, Docker Compose, Prometheus, Grafana.

## 1. Giới thiệu và phạm vi

### 1.1. Bài toán

Một cửa hàng thời trang cần quản lý catalog có nhiều biến thể size/màu, tồn kho theo từng SKU, giỏ hàng, đơn hàng, địa chỉ giao nhận và các vai trò vận hành. Nếu gom mọi chức năng vào một ứng dụng và một schema chung, ranh giới nghiệp vụ, quyền sở hữu dữ liệu và giao tiếp giữa các phần khó thể hiện. Đồ án dùng các miền dịch vụ độc lập để minh họa cách thiết kế và triển khai hệ thống đó.

### 1.2. Mục tiêu

- Cung cấp giao diện mua sắm cho Customer và trang quản trị cho Admin.
- Phân chia service theo miền nghiệp vụ, tách quyền sở hữu dữ liệu.
- Kết hợp REST cho thao tác cần kết quả ngay và RabbitMQ cho xử lý sự kiện.
- Bảo vệ API bằng JWT, RBAC và kiểm tra quyền sở hữu đơn hàng.
- Đóng gói, khởi động và giám sát hệ thống bằng công cụ container.

### 1.3. Tác nhân và chức năng

| Tác nhân | Chức năng chính |
|---|---|
| Customer | Đăng ký/đăng nhập; duyệt, tìm và lọc sản phẩm; chọn biến thể; quản lý giỏ; nhập thông tin nhận hàng; đặt COD hoặc Online/VietQR; theo dõi và hủy đơn PENDING. |
| Admin | Quản lý sản phẩm/danh mục; điều chỉnh tồn và xem lịch sử kho; xem, duyệt, hủy và cập nhật đơn; quản lý khách hàng; xem thống kê vận hành. |
| Người vận hành | Khởi động Compose; theo dõi trạng thái, metrics, hàng đợi và dashboard. |

Chi tiết Use Case, yêu cầu chức năng/phi chức năng và ERD khái niệm nằm trong [PROJECT_ANALYSIS.md](PROJECT_ANALYSIS.md).

## 2. Kiến trúc hệ thống

### 2.1. Các thành phần

| Thành phần | Trách nhiệm | Dữ liệu sở hữu |
|---|---|---|
| API Gateway | Cửa vào API, JWT/RBAC, kiểm tra trạng thái tài khoản, định tuyến và health tổng hợp. | Không có database nghiệp vụ. |
| Auth Service | Đăng ký, đăng nhập, hồ sơ, trạng thái người dùng và vai trò. | PostgreSQL auth_db. |
| Product & Catalog Service | Danh mục, sản phẩm, ảnh, giá và các biến thể. | MongoDB product_db. |
| Inventory Service | Tồn theo product/size/color, reservation, nhập/điều chỉnh kho và lịch sử movement. | PostgreSQL inventory_db. |
| Order & Cart Service | Cart theo người dùng, xác thực checkout, đơn, trạng thái và outbox. | PostgreSQL order_db; Redis cho cart. |
| Payment & Notification Service | Tạo/cập nhật giao dịch mô phỏng, nhận event, lưu notification/outbox và log hóa đơn. | PostgreSQL payment_db. |
| Hạ tầng | Broker, metrics, dashboard và web server. | RabbitMQ; Prometheus/Grafana có volume riêng. |

Gateway là thành phần hạ tầng, không phải service nghiệp vụ thứ sáu. Payment và Notification được gộp trong cùng service ở phiên bản hiện tại.

### 2.2. Công nghệ và cổng truy cập

| Công nghệ | Vai trò |
|---|---|
| React, Vite, Nginx | Giao diện web; Nginx phục vụ static bundle và proxy /api. |
| Node.js, Express | API Gateway và năm service nghiệp vụ. |
| PostgreSQL | Auth, inventory, order và payment. |
| MongoDB | Catalog sản phẩm/danh mục. |
| Redis | Giỏ hàng truy cập nhanh. |
| RabbitMQ | Phân phối order/payment events. |
| Docker Compose | Mạng, healthcheck, dependency và persistent volumes. |
| Prometheus, Grafana | Thu thập metrics và dashboard vận hành. |

Website mở tại http://localhost:3010, Gateway tại http://localhost:8010; Prometheus tại http://localhost:9091, Grafana tại http://localhost:3001, RabbitMQ Management tại http://localhost:15672. Các service nghiệp vụ và database không publish cổng host; giao tiếp nội bộ qua mạng Compose.

### 2.3. Database-per-Service

Mỗi service sở hữu schema/database của mình. Các liên hệ như user_id hoặc product_id giữa database là tham chiếu nghiệp vụ bằng ID, không phải khóa ngoại liên database. Service cần dữ liệu miền khác gọi API của chủ sở hữu hoặc nhận event, tránh truy cập trực tiếp database của service khác. Redis chỉ là store cho cart, không thay thế database đơn hàng.

### 2.4. Giao tiếp đồng bộ và bất đồng bộ

**Checkout đồng bộ:** Browser gửi đơn qua Gateway. Order Service đọc lại catalog và giá từ Product Service, gọi Inventory Service để reserve SKU bằng cập nhật có điều kiện trong transaction, sau đó ghi đơn PENDING cùng outbox vào order_db. Nếu bước ghi đơn lỗi sau khi reserve, Order gọi thao tác release bù. Tổng tiền được tính phía server.

**Xử lý đơn bất đồng bộ:** Khi Admin đổi trạng thái đơn, Order ghi trạng thái và event vào outbox trong cùng transaction. Worker publish message bền vững lên RabbitMQ. Inventory xử lý ORDER_CONFIRMED hoặc ORDER_CANCELLED; Payment & Notification lưu lịch sử sự kiện và log hóa đơn mô phỏng. Event ID giúp consumer idempotent. Mô hình giao nhận là at-least-once, không tuyên bố exactly-once.

Sơ đồ component và sequence đầy đủ nằm trong [ARCHITECTURE.md](ARCHITECTURE.md).

## 3. Quy tắc nghiệp vụ và bảo mật

### 3.1. Đơn hàng và tồn kho

- Tồn được quản lý theo SKU gồm product, size và color; quantity là tồn vật lý, reserved là lượng giữ cho đơn đang chờ.
- Đơn mới có trạng thái PENDING. Inventory reserve trước khi Order tạo bản ghi đơn.
- Admin xác nhận: event xử lý chuyển reserved thành hàng đã bán bằng cách giảm cả reserved và quantity.
- Hủy đơn PENDING: giải phóng reserved, không giảm quantity vật lý.
- COD giữ trạng thái UNPAID cho đến khi có nghiệp vụ giao nhận/thu tiền được tích hợp.
- Hủy đơn đã xác nhận và quy trình refund chưa thuộc phạm vi luồng hiện tại.

### 3.2. Thanh toán

Backend tính số tiền dựa trên giá catalog và số lượng đã xác thực. COD và Online/VietQR được lưu cùng đơn. QR cần cấu hình thông tin tài khoản demo trong .env; thao tác xác nhận đã chuyển khoản là mô phỏng thủ công. Hệ thống chưa kết nối webhook ngân hàng, cổng thanh toán production hoặc đối soát tự động.

### 3.3. Bảo mật

- Auth cấp JWT sau đăng nhập; Gateway xác minh chữ ký, hạn token và role.
- API quản trị yêu cầu role ADMIN; tài khoản bị khóa không được tiếp tục sử dụng.
- Order Service giới hạn Customer vào các đơn thuộc user của mình.
- Giao tiếp nội bộ nhạy cảm dùng secret cấu hình; credential mặc định chỉ dành cho demo local.
- Frontend đi qua Nginx cùng origin; database và service nghiệp vụ không mở trực tiếp ra host.
- Notification được lưu/in log, chưa gửi email thật.

## 4. Triển khai, chịu lỗi và giám sát

### 4.1. Đóng gói

Docker Compose khởi động PostgreSQL, MongoDB, Redis và RabbitMQ; service chờ dependency sẵn sàng qua healthcheck/retry; Gateway và Frontend phụ thuộc vào service. Named volume giữ dữ liệu khi container dừng. db-bootstrap là tác vụ khởi tạo chạy một lần; trạng thái Exited (0) sau khi hoàn thành là bình thường.

Hướng dẫn chạy chi tiết, cấu hình .env, URL và lệnh dừng được duy trì trong [README.md](../README.md).

### 4.2. Chịu lỗi và nhất quán sự kiện

- Kết nối database và RabbitMQ có retry/reconnect.
- RabbitMQ exchange/queue bền vững; consumer dùng manual acknowledgement.
- Transactional outbox bảo vệ event sau khi transaction nghiệp vụ commit thành công nhưng broker đang gián đoạn.
- Consumer lưu event ID đã xử lý cùng thay đổi nghiệp vụ để chịu được message gửi lại.
- Reserve/release kho là giao tiếp REST đồng bộ; nếu ghi đơn lỗi, Order thực hiện bù trừ.

### 4.3. Quan sát hệ thống

Gateway và năm service cung cấp /metrics: số request, latency histogram, request đang hoạt động, uptime và bộ nhớ RSS. Prometheus scrape định kỳ; Grafana cung cấp dashboard request rate, 5xx, p95, memory, uptime, active requests. RabbitMQ Management cho phép quan sát queue và consumer.

Phiên bản hiện tại chưa có Alertmanager, distributed tracing, log aggregation hay kiểm thử tải.

## 5. Kiểm thử và kết quả

Quy trình kiểm thử và hướng dẫn chạy có trong [TESTING.md](TESTING.md). Bộ smoke test là API integration check chỉ đọc, không tạo đơn hay sửa tồn; kiểm tra frontend/Gateway health, đăng nhập demo hai vai trò, catalog, từ chối quyền Customer trên API Admin, thống kê/movement của Admin, Prometheus targets và Grafana health. Ngoài ra tài liệu định nghĩa các kịch bản nghiệp vụ checkout hợp lệ/hết hàng, duyệt/hủy đơn, thanh toán và phục hồi RabbitMQ.

**Phạm vi bằng chứng:** build frontend, kiểm tra cú pháp JavaScript, cấu hình Compose và smoke check được mô tả trong tài liệu kiểm thử. Kịch bản chịu lỗi RabbitMQ và luồng UI nghiệp vụ cần được chạy/ghi hình trong môi trường của nhóm trước khi tuyên bố đã quan sát trực tiếp tại buổi báo cáo. Không thay kết quả mong đợi trong bảng kiểm thử bằng kết quả thực tế nếu chưa chạy.

Để nộp, nên bổ sung ảnh chụp có ngày chạy từ: docker compose ps, Gateway health, Customer storefront, Admin order, RabbitMQ queues, Prometheus Targets và Grafana dashboard.

## 6. Đối chiếu tiêu chí rubric

| Tiêu chí | Thiết kế/triển khai | Bằng chứng nên trình bày |
|---|---|---|
| Phân tích và thiết kế hệ thống | Use Case, yêu cầu chức năng, ERD, quy tắc nghiệp vụ | PROJECT_ANALYSIS.md, sơ đồ Use Case/ERD trên slide |
| Kiến trúc Microservices | Gateway và năm miền độc lập; Database-per-Service; REST/event | ARCHITECTURE.md, Compose và sơ đồ kiến trúc |
| Chức năng và nghiệp vụ | Catalog, cart, checkout, kho, order, payment demo, admin | Demo hai vai trò Customer/Admin |
| Giao tiếp/tích hợp | REST nội bộ, RabbitMQ, VietQR mô phỏng | Sequence diagram, RabbitMQ Management |
| Quản lý dữ liệu và bảo mật | PostgreSQL/MongoDB/Redis; JWT, RBAC, order ownership | API 403, DB/service map |
| Đóng gói/triển khai | Dockerfile, Compose, healthcheck, volume | docker compose ps, trang web hoạt động |
| Giám sát | Prometheus scrape, Grafana dashboard | Targets UP và dashboard |
| Kiểm thử/chất lượng | Smoke check, cú pháp, bundle và Compose validation | TESTING.md, log kiểm thử thực tế |
| Báo cáo/demo/hỏi đáp | Báo cáo này và kịch bản trình bày | FINAL_PRESENTATION.md, demo trực tiếp |

## 7. Hạn chế và hướng phát triển

1. Tích hợp webhook/đối soát thanh toán và cơ chế hoàn tiền thực tế.
2. Tích hợp email provider; hiện notification chỉ lưu lịch sử và log.
3. Tách Payment và Notification khi cần mở rộng độc lập.
4. Bổ sung unit/contract tests, tải đồng thời, rate limiting và kiểm tra bảo mật tự động.
5. Bổ sung Alertmanager, tracing phân tán, log tập trung, backup/restore và secret management.
6. Hoàn thiện quy trình giao hàng, cập nhật trạng thái vận chuyển và hủy/hoàn kho sau xác nhận.

## Kết luận

Đồ án hiện thực một hệ thống thương mại điện tử thời trang theo các ranh giới dịch vụ, dữ liệu riêng và hai hình thức giao tiếp. REST hỗ trợ checkout cần phản hồi ngay; RabbitMQ cùng outbox hỗ trợ xử lý hậu kỳ chịu lỗi. Docker Compose làm cho hệ thống có thể chạy đồng nhất, còn Prometheus/Grafana hỗ trợ quan sát. Các giới hạn thanh toán, email và kiểm thử được nêu cụ thể để phạm vi báo cáo phản ánh đúng mức triển khai.

## Tài liệu nội bộ dự án

- [Phân tích yêu cầu, Use Case và ERD](PROJECT_ANALYSIS.md)
- [Kiến trúc và giao tiếp service](ARCHITECTURE.md)
- [Kịch bản kiểm thử](TESTING.md)
- [Lời trình bày và hướng dẫn demo](FINAL_PRESENTATION.md)

