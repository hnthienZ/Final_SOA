# Phân tích và thiết kế hệ thống

## 1. Bài toán và phạm vi

**Tên đề tài:** Xây dựng hệ thống bán lẻ thời trang trực tuyến theo Kiến trúc Hướng Dịch vụ (Fashion E-Commerce System based on SOA/Microservices).

Hệ thống phục vụ cửa hàng thời trang có hai vai trò. Customer đăng ký, đăng nhập, tìm/lọc sản phẩm, chọn biến thể, quản lý giỏ, đặt hàng, chọn COD hoặc chuyển khoản QR và theo dõi đơn. Admin quản lý danh mục/sản phẩm, nhập và điều chỉnh kho, xử lý đơn, quản lý khách hàng và xem số liệu vận hành.

Phạm vi đồ án mô phỏng thanh toán VietQR và hóa đơn/notification. Xác nhận đã chuyển khoản vẫn là thao tác demo; hệ thống không kết nối webhook ngân hàng và không gửi email thật. Dự án được thiết kế để chạy cục bộ hoặc chia sẻ tạm thời bằng Cloudflare Quick Tunnel; không chứa cấu hình production.

## 2. Tác nhân và Use Case

```mermaid
flowchart LR
  Customer[Customer]
  Admin[Admin]
  Bank[Ứng dụng ngân hàng / VietQR]
  Broker[RabbitMQ]

  subgraph FashionShop[Hệ thống Fashion E-Commerce]
    UC1((Đăng ký / đăng nhập))
    UC2((Tìm kiếm, lọc và xem sản phẩm))
    UC3((Chọn màu, size, số lượng))
    UC4((Quản lý giỏ hàng))
    UC5((Đặt hàng và nhập địa chỉ nhận))
    UC6((Chọn COD / VietQR))
    UC7((Theo dõi / hủy đơn))
    UC8((Quản lý sản phẩm và danh mục))
    UC9((Nhập kho / xem lịch sử kho))
    UC10((Duyệt, hủy, hoàn tất đơn))
    UC11((Quản lý khách hàng))
    UC12((Xem dashboard và metrics))
    UC13((Phát sự kiện đơn / thanh toán))
    UC14((Cập nhật kho và notification))
  end

  Customer --> UC1
  Customer --> UC2
  Customer --> UC3
  Customer --> UC4
  Customer --> UC5
  Customer --> UC6
  Customer --> UC7
  Admin --> UC1
  Admin --> UC8
  Admin --> UC9
  Admin --> UC10
  Admin --> UC11
  Admin --> UC12
  UC6 --> Bank
  UC10 --> UC13
  UC13 --> Broker
  Broker --> UC14
```

## 3. Yêu cầu chức năng

| Mã | Yêu cầu | Vai trò / miền |
|---|---|---|
| FR-01 | Đăng ký tài khoản Customer; đăng nhập; khóa/mở khóa tài khoản | Customer, Admin / Auth |
| FR-02 | Duyệt, tìm, lọc theo category, size, color; xem ảnh, mô tả, giá và biến thể | Customer / Product |
| FR-03 | Thêm, sửa, xóa sản phẩm; tạo danh mục; khai báo biến thể size/màu | Admin / Product |
| FR-04 | Xem tồn khả dụng theo SKU; nhập và điều chỉnh kho có lưu lịch sử | Customer (đọc SKU), Admin / Inventory |
| FR-05 | Cart theo user, chuẩn hóa lại dữ liệu sản phẩm/giá từ Product Service | Customer / Order |
| FR-06 | Đặt đơn cần địa chỉ người nhận; Inventory giữ chỗ trước khi tạo đơn | Customer / Order + Inventory |
| FR-07 | Customer xem đơn của mình và hủy đơn còn PENDING; Admin duyệt/hủy/hoàn tất | Customer, Admin / Order |
| FR-08 | COD hoặc tạo giao dịch Online/VietQR theo tổng tiền do backend tính | Customer / Payment |
| FR-09 | Cập nhật thanh toán, phát event; ghi lịch sử notification và log hóa đơn mô phỏng | Payment / Notification |
| FR-10 | Prometheus thu metrics và Grafana trực quan hoạt động service | Vận hành |

## 4. Yêu cầu phi chức năng

- **Tách biệt dữ liệu:** mỗi miền sở hữu database riêng; không truy vấn chéo database giữa các service.
- **Bảo mật:** Gateway xác thực JWT, RBAC theo Customer/Admin; service kiểm tra chủ sở hữu đơn và internal secret cho lời gọi nội bộ.
- **Nhất quán kho:** giữ chỗ đồng bộ trong transaction; không oversell do kiểm tra cập nhật có điều kiện. Event có eventId để chống áp dụng lặp.
- **Chịu lỗi:** DB khởi động có retry/healthcheck; RabbitMQ consumer reconnect, message durable/manual-ack; Order và Payment dùng transactional outbox.
- **Quan sát được:** HTTP request count/latency, lỗi 5xx, uptime, active requests và RSS memory được scrape mỗi 15 giây.
- **Triển khai:** Docker Compose, healthcheck/dependency condition, volume giữ dữ liệu; tunnel chỉ là chia sẻ demo tạm thời.
- **Bảo trì:** mỗi service có Dockerfile/package riêng; cấu hình môi trường đặt trong Compose/.env, tài liệu và smoke check đi kèm.

## 5. Thiết kế dữ liệu (ERD khái niệm)

Các nhóm bảng trong ERD thuộc những database khác nhau. Đường liên kết chấm biểu thị quan hệ nghiệp vụ tham chiếu bằng ID; không phải foreign key liên database.

```mermaid
erDiagram
  USERS {
    int id PK
    string email UK
    string password_hash
    string role
    string name
    string phone
    string address
    boolean active
    datetime created_at
  }
  CATEGORIES {
    objectid id PK
    string name UK
    string description
    datetime created_at
  }
  PRODUCTS {
    objectid id PK
    string name
    string category
    decimal price
    string description
    string image
    array variants "size, color"
    datetime created_at
  }
  STOCK {
    string product_id PK
    string size PK
    string color PK
    int quantity
    int reserved
  }
  INVENTORY_MOVEMENTS {
    bigint id PK
    string product_id
    string size
    string color
    int delta
    int quantity_after
    string reason
    string actor_id
    datetime created_at
  }
  ORDERS {
    uuid id PK
    string user_id
    string user_email
    string status
    string payment_method
    string payment_status
    string shipping_address
    json items
    decimal total
    datetime created_at
  }
  PAYMENTS {
    uuid id PK
    string order_id UK
    string user_id
    decimal amount
    string method
    string status
    string user_email
    datetime created_at
  }
  NOTIFICATIONS {
    bigint id PK
    string event_id UK
    string user_email
    string event
    string order_id
    json payload
    datetime created_at
  }

  USERS ||..o{ ORDERS : "user_id tham chiếu"
  PRODUCTS ||..o{ STOCK : "product_id tham chiếu"
  PRODUCTS ||..o{ INVENTORY_MOVEMENTS : "product_id tham chiếu"
  ORDERS ||..o| PAYMENTS : "order_id tham chiếu"
  ORDERS ||..o{ NOTIFICATIONS : "order_id tham chiếu"
```

**Database-per-service:** auth_db.users; MongoDB product_db.categories/products; inventory_db.stock/stock_events/inventory_movements; order_db.orders/order_outbox; payment_db.payments/payment_outbox/notifications. Cart dùng Redis theo khóa user, không phải bảng quan hệ.

## 6. Quy tắc nghiệp vụ quan trọng

1. Giá và tên sản phẩm trong đơn được Order Service đọc lại từ Product Service; không tin giá gửi từ trình duyệt.
2. Số khả dụng là quantity - reserved. Đặt hàng phải reserve đủ mọi SKU trước khi commit đơn; lỗi ghi đơn thì gọi release bù trừ.
3. PENDING -> CONFIRMED phát event khiến Inventory trừ quantity và giảm reserved. PENDING -> CANCELLED chỉ giải phóng reserved. Đơn đã xác nhận mới được chuyển COMPLETED.
4. order.status và payment_status là hai state machine riêng. COD không giả lập trạng thái đã thu tiền; Online ở bản demo cần thao tác xác nhận.
5. Producer ghi trạng thái nghiệp vụ và outbox trong cùng transaction. Consumer dùng event ID để nhận message giao lại an toàn.

## 7. Traceability với rubric

| Rubric | Bằng chứng trong source |
|---|---|
| Use Case, ERD, phân tích nghiệp vụ | Tài liệu này và docs/ARCHITECTURE.md |
| Microservices, trách nhiệm rõ | Năm service trong backend/services/, sơ đồ Mermaid và bảng service |
| REST, broker, tích hợp | Gateway proxy, Order→Inventory/Product, RabbitMQ events/outbox |
| Bảo mật, quản lý dữ liệu | JWT/RBAC ở Gateway; quyền sở hữu đơn; database tách biệt |
| Docker và khả năng truy cập | docker-compose.yml, healthcheck, volumes; profile internet |
| Prometheus/Grafana | monitoring/prometheus/, monitoring/grafana/; /metrics ở 6 HTTP apps |
| Kiểm thử | scripts/smoke-test.ps1, docs/TESTING.md |
| Báo cáo, demo, phản biện | README, tài liệu kiến trúc, kịch bản demo/câu hỏi |
