# Kiến trúc Fashion E-Commerce SOA

## 1. Sơ đồ triển khai

~~~mermaid
flowchart LR
  Browser[Trình duyệt] -->|HTTPS tunnel hoặc HTTP local| FE[React + Nginx :80]
  FE -->|/api proxy| GW[API Gateway :8000]
  GW --> AUTH[Auth Service :8001]
  GW --> PROD[Product & Catalog :8002]
  GW --> INV[Inventory :8003]
  GW --> ORD[Order & Cart :8004]
  GW --> PAY[Payment & Notification :8006]
  AUTH --> ADB[(PostgreSQL auth_db)]
  PROD --> MDB[(MongoDB product_db)]
  INV --> IDB[(PostgreSQL inventory_db)]
  ORD --> ODB[(PostgreSQL order_db)]
  ORD --> REDIS[(Redis cart)]
  PAY --> PDB[(PostgreSQL payment_db)]
  ORD -->|REST reserve/release, validate product| INV
  ORD -->|REST read catalog| PROD
  ORD -->|internal REST order validation| PAY
  ORD -->|transactional outbox| MQ[(RabbitMQ)]
  PAY -->|transactional outbox| MQ
  MQ -->|order events| INV
  MQ -->|business events| PAY
  MQ -->|payment success| ORD
  PROM[Prometheus :9090] -->|scrape /metrics| GW
  PROM -->|scrape /metrics| AUTH
  PROM -->|scrape /metrics| PROD
  PROM -->|scrape /metrics| INV
  PROM -->|scrape /metrics| ORD
  PROM -->|scrape /metrics| PAY
  GRAF[Grafana :3000] --> PROM
~~~

## 2. Service và quyền sở hữu dữ liệu

| Miền nghiệp vụ | Service | Giao tiếp chính | Database / store |
|---|---|---|---|
| Identity & Auth | auth-service | Login/register/profile; Gateway xác thực token và trạng thái user | PostgreSQL auth_db: users |
| Product & Catalog | product-service | REST catalog/product/category | MongoDB product_db: products, categories |
| Inventory | inventory-service | REST đọc/reserve/release/nhập kho; RabbitMQ xác nhận/hủy đơn | PostgreSQL inventory_db: stock, stock_events, inventory_movements |
| Order & Cart | order-service | REST checkout/trạng thái; Redis cart; publish/consume event | PostgreSQL order_db: orders, order_outbox; Redis |
| Payment & Notification | payment-service | REST tạo/xác nhận giao dịch; RabbitMQ consume event và cập nhật notification | PostgreSQL payment_db: payments, payment_outbox, notifications |

API Gateway và các database/broker/monitoring là hạ tầng, không tính vào năm miền nghiệp vụ.

## 3. Luồng đặt hàng đồng bộ

~~~mermaid
sequenceDiagram
  actor C as Customer
  participant UI as React
  participant G as API Gateway
  participant O as Order Service
  participant P as Product Service
  participant I as Inventory Service
  participant DB as order_db
  participant R as Redis

  C->>UI: Checkout items + người nhận + COD/ONLINE
  UI->>G: POST /api/orders + JWT
  G->>G: Verify JWT, kiểm tra role/trạng thái tài khoản
  G->>O: Chuyển tiếp user context
  O->>P: GET sản phẩm, giá và biến thể authoritative
  P-->>O: Catalog item
  O->>I: POST /reserve cho từng SKU
  I->>I: Transaction có điều kiện, kiểm tra available
  I-->>O: Thành công hoặc 409 thiếu hàng
  O->>DB: Transaction INSERT order + order_outbox
  O->>R: Xóa cart sau khi tạo đơn
  O-->>UI: 201 order PENDING
~~~

Nếu bước ghi đơn thất bại sau khi reserve, Order Service gọi release để bù trừ. Giá từ client không được dùng để tính tổng.

## 4. Luồng event khi duyệt/hủy đơn

~~~mermaid
sequenceDiagram
  actor A as Admin
  participant G as API Gateway
  participant O as Order Service
  participant DB as order_db
  participant MQ as RabbitMQ
  participant I as Inventory Service
  participant N as Payment & Notification

  A->>G: PUT /api/orders/:id/status
  G->>G: Xác thực JWT và role ADMIN
  G->>O: Chuyển tiếp yêu cầu
  O->>DB: Transaction cập nhật trạng thái + outbox event
  O-->>A: Trạng thái mới
  O->>MQ: Worker publish persistent event
  MQ-->>I: ORDER_CONFIRMED hoặc ORDER_CANCELLED
  MQ-->>N: Event notification
  I->>I: Idempotency theo eventId, trừ hoặc giải phóng kho
  N->>N: Lưu notification, log hóa đơn mô phỏng
~~~

Producer dùng transactional outbox để event không mất giữa commit dữ liệu và publish. Queue/message bền vững, consumer manual-ack và reconnect; event ID chống tác động trùng. Đây là at-least-once delivery, không tuyên bố exactly-once.

## 5. State machine

~~~text
Order:   PENDING -> CONFIRMED -> COMPLETED
         PENDING -> CANCELLED

Payment: PENDING -> PAID
         COD giữ UNPAID cho đến khi hệ thống giao nhận được tích hợp.
~~~

Inventory giữ reserve khi order PENDING. Confirm giảm cả quantity và reserved; hủy PENDING chỉ giảm reserved. Hủy đơn đã xác nhận chưa được hỗ trợ trong luồng hiện tại vì cần quy trình hoàn kho/refund riêng.

## 6. Bảo mật và mạng

- Frontend gọi API cùng origin qua Nginx /api proxy; không nhúng localhost API URL, nên hoạt động trong tunnel.
- Host chỉ publish frontend, gateway/monitoring và RabbitMQ UI trên loopback 127.0.0.1; service/database còn lại chỉ truy cập trong mạng Compose.
- Gateway kiểm JWT, gọi Auth /me để kiểm trạng thái account, gắn user context và áp dụng RBAC.
- Customer chỉ xem dữ liệu của mình; service Order kiểm tra chủ sở hữu khi xem/hủy đơn.
- Payment gọi Order internal endpoint bằng INTERNAL_SECRET. Secret/password trong Compose là demo local.
- Cloudflare Quick Tunnel là endpoint tạm thời, không thay thế HTTPS/domain/reverse proxy và secret manager dùng production.

## 7. Resilience và quan sát

- PostgreSQL, MongoDB, Redis, RabbitMQ có healthcheck; backend có retry/reconnect và HTTP healthcheck.
- Compose chờ các service khỏe trước khi bật Gateway/Frontend; dependency không khỏe sẽ làm trạng thái Gateway báo lỗi.
- Mỗi HTTP service có GET /metrics với Prometheus counter, histogram latency buckets, active request gauge, process uptime và RSS memory.
- Prometheus scrape mỗi 15 giây, lưu tối đa 7 ngày. Grafana provision datasource và dashboard gồm request rate, 5xx, p95 latency, memory, uptime, active requests.
- RabbitMQ queue/consumer được giám sát thêm qua Management UI. Bản đồ hiện chưa cấu hình alertmanager, distributed tracing hay log aggregation.

## 8. Cổng

| Thành phần | Port container | Port host |
|---|---:|---:|
| Frontend Nginx | 80 | 3010 |
| Gateway | 8000 | 8010 |
| Auth / Product / Inventory / Order / Payment | 8001/8002/8003/8004/8006 | Không publish |
| RabbitMQ AMQP / Management | 5672/15672 | 5672/15672 |
| Prometheus / Grafana | 9090/3000 | 9091/3001 |

Host bindings là loopback để các trang quản trị không bị publish công khai ngoài ý muốn.
