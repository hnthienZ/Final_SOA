# Kiến Trúc Tổng Thể SOA / Microservices

## 1. Sơ đồ Kiến trúc Tổng thể

```mermaid
flowchart TB
  subgraph Clients[Tầng Giao diện - 2 UI tách biệt]
    StoreUI[Storefront UI\nGiao diện Khách hàng]
    AdminUI[Admin Dashboard\nGiao diện Quản trị]
  end

  Tunnel[Cloudflare Tunnel / ngrok\nTruy cập Internet công khai] --> Nginx[Nginx Reverse Proxy :80]
  StoreUI --> Nginx
  AdminUI --> Nginx

  Nginx -->|/api/*| GW[API Gateway :8000\nJWT + RBAC ROLE_USER/ROLE_ADMIN\nRate Limit + OpenAPI 3.0]

  subgraph CoreServices[5 Core Microservices độc lập]
    AUTH[1. Identity & Auth\n:8001]
    PROD[2. Product & Catalog\n:8002]
    INV[3. Inventory\n:8003]
    ORD[4. Order & Cart\n:8004]
    PAY[5. Payment & Notification\n:8006]
  end

  GW --> AUTH
  GW --> PROD
  GW --> INV
  GW --> ORD
  GW --> PAY

  subgraph DataStores[Tầng Dữ liệu - Database per Service]
    ADB[(PostgreSQL\nauth_db)]
    MDB[(MongoDB\nproduct_db)]
    IDB[(PostgreSQL\ninventory_db)]
    ODB[(PostgreSQL\norder_db)]
    PDB[(PostgreSQL\npayment_db)]
    REDIS[(Redis\nCart & Stock Cache)]
  end

  AUTH --> ADB
  PROD --> MDB
  INV --> IDB
  INV --> REDIS
  ORD --> ODB
  ORD --> REDIS
  PAY --> PDB

  ORD -->|Đồng bộ REST:\nKiểm giá & biến thể| PROD
  ORD -->|Đồng bộ REST:\nReserve / Release kho| INV
  PAY -->|Đồng bộ REST:\nĐối chiếu đơn| ORD

  MQ[[RabbitMQ Topic Exchange\nfashion.events + DLQ]]
  PROD -.->|catalog.product.*| MQ
  ORD -.->|Transactional Outbox\norder.*| MQ
  PAY -.->|Transactional Outbox\npayment.*| MQ
  MQ -.->|Consume idempotent| INV
  MQ -.->|Consume idempotent| ORD
  MQ -.->|Consume idempotent| PAY

  subgraph External[Dịch vụ bên thứ 3]
    CLOUD[Cloudinary API]
    VNP[VNPay Sandbox\nHMAC-SHA512]
    SMTP[SMTP Server\nMailpit / Gmail]
  end

  PROD --> CLOUD
  PAY --> VNP
  PAY --> SMTP

  subgraph Observability[Giám sát Hệ thống]
    PROM[Prometheus :9090]
    GRAF[Grafana Dashboard :3000]
  end

  PROM -->|Scrape /metrics 15s| GW
  PROM -->|Scrape /metrics 15s| AUTH
  PROM -->|Scrape /metrics 15s| PROD
  PROM -->|Scrape /metrics 15s| INV
  PROM -->|Scrape /metrics 15s| ORD
  PROM -->|Scrape /metrics 15s| PAY
  GRAF --> PROM
```

---

## 2. Hai Luồng Giao Tiếp Tiêu Biểu (Trọng tâm Slide & Vấn đáp)

### 2.1. Luồng 1 — Giao tiếp Đồng bộ (REST API): Đặt hàng & Giữ chỗ Tồn kho chống Oversell

Khi 2 khách hàng cùng bấm "Đặt hàng" cho chiếc áo cuối cùng, hệ thống bắt buộc phản hồi tức thì ai mua được và ai hết hàng, do đó sử dụng **REST đồng bộ + Khóa dòng giao dịch (`SELECT ... FOR UPDATE`)**:

```mermaid
sequenceDiagram
  autonumber
  actor C as Khách hàng
  participant GW as API Gateway
  participant O as Order Service
  participant R as Redis (Cart)
  participant P as Product Service
  participant I as Inventory Service
  participant DB as order_db

  C->>GW: POST /api/orders (Bearer JWT)
  GW->>GW: Verify JWT + Kiểm tra tài khoản active
  GW->>O: Forward kèm x-user-id, x-user-email
  O->>R: Đọc giỏ hàng cart:<userId>
  O->>P: GET /products/:id (Lấy giá & biến thể chuẩn)
  O->>I: POST /internal/reserve (orderId, items)
  Note over I: Transaction: Sort SKU -> SELECT FOR UPDATE<br/>Kiểm tra (quantity - reserved) >= qty<br/>Tăng reserved & ghi stock_reservations
  alt Đủ tồn kho
    I-->>O: 201 Reserved
    O->>DB: Transaction: INSERT orders + order_items + outbox(order.created)
    O->>R: Xóa giỏ hàng Redis
    O-->>C: 201 Created (Order PENDING)
  else Hết hàng (Tranh chấp chiếc áo cuối)
    I-->>O: 409 OUT_OF_STOCK
    O-->>C: 409 Chỉ còn X sản phẩm khả dụng
  end
```
*Bù trừ Saga:* Nếu `I` đã giữ chỗ thành công nhưng bước ghi `order_db` gặp sự cố, `Order Service` tự động gọi `POST /internal/release` để hoàn trả ngay lượng `reserved`.

### 2.2. Luồng 2 — Giao tiếp Bất đồng bộ (Event-Driven qua RabbitMQ): Thanh toán VNPay / Duyệt đơn → Trừ kho thật & Gửi Email hóa đơn

```mermaid
sequenceDiagram
  autonumber
  actor User as Khách hàng / Admin
  participant P as Payment Service
  participant O as Order Service
  participant MQ as RabbitMQ (fashion.events)
  participant I as Inventory Service
  participant M as Notification (Nodemailer SMTP)

  alt Khách thanh toán qua VNPay Sandbox
    User->>P: GET /api/payments/vnpay/return?vnp_...&vnp_SecureHash=...
    P->>P: Verify chữ ký HMAC-SHA512 & số tiền<br/>Transaction: status='PAID' + outbox(payment.success)
    P-->>MQ: Publish payment.success
    MQ-->>O: Consume payment.success (Idempotent)
    O->>O: Transaction: payment_status='PAID', status='CONFIRMED'<br/>+ outbox(order.confirmed)
  else Admin bấm "Duyệt đơn" trên Dashboard
    User->>O: PATCH /api/admin/orders/:id/status {status:'CONFIRMED'}
    O->>O: Transaction: status='CONFIRMED' + outbox(order.confirmed)
  end

  O-->>MQ: Publish order.confirmed
  par Xử lý song song, độc lập giữa các Consumer
    MQ-->>I: Queue inventory.order_events
    I->>I: processOnce(eventId): Giảm quantity & reserved,<br/>chuyển reservation -> COMMITTED, ghi ORDER_COMMIT
  and
    MQ-->>M: Queue notification.events
    M->>M: Render hóa đơn HTML & gửi qua SMTP (Mailpit/Gmail),<br/>lưu lịch sử notifications (SENT)
  end
```

---

## 3. Máy trạng thái (State Machines)

### 3.1. Trạng thái Đơn hàng (`orders.status`)
```text
PENDING ──(Admin duyệt / VNPay PAID)──► CONFIRMED ──(Giao cho ĐVVC)──► SHIPPING ──(Giao thành công)──► COMPLETED
   │                                        │
   └──(Khách hủy / Admin hủy / Timeout)─────┴──(Admin hủy: hoàn kho thật + hoàn tiền VNPay)──► CANCELLED
```

### 3.2. Trạng thái Thanh toán (`payments.status` / `orders.payment_status`)
- **COD:** `UNPAID` khi tạo đơn → tự động chuyển `PAID` khi đơn hàng đạt `COMPLETED` (hoặc `FAILED` nếu hủy).
- **VNPAY:** `PENDING` khi khởi tạo → `PAID` khi xác thực chữ ký `vnp_SecureHash` có `vnp_ResponseCode = '00'` (hoặc `FAILED` nếu khách hủy tại cổng). Nếu đơn đã `PAID` bị Admin hủy → chuyển sang `REFUNDED` và phát sự kiện `payment.refunded`.

---

## 4. Các mẫu thiết kế nâng cao (Đạt chuẩn Rubric 9.5 – 10.0)

1. **Transactional Outbox Pattern:** `Order Service` và `Payment Service` ghi thay đổi dữ liệu nghiệp vụ và bản ghi `outbox` trong **cùng một ACID transaction** của PostgreSQL. Tiến trình nền đọc `outbox` và đẩy lên RabbitMQ với `ConfirmChannel` (chỉ đánh dấu `published_at` khi broker xác nhận). Nếu RabbitMQ tạm sập, không một sự kiện nào bị thất thoát.
2. **Idempotent Consumer (`processed_events`):** Mọi consumer lưu `(event_id, consumer)` vào bảng `processed_events` trong cùng transaction với thao tác cập nhật kho/đơn, đảm bảo mô hình giao nhận *At-Least-Once* không bao giờ trừ kho hai lần.
3. **Retry Backoff & Dead-Letter Queue (DLQ):** Nếu consumer gặp lỗi tạm thời, sự kiện được thử lại tối đa 5 lần với độ trễ tăng dần (`x-retry-count`), sau đó tự động chuyển sang `fashion.events.dlq` để không làm nghẽn hàng đợi chính.
4. **Defense-in-Depth Security:**
   - Mạng ngoài chỉ chạm tới Nginx (`3010`) và API Gateway (`8010`); toàn bộ 5 microservices và các DB hoàn toàn cô lập trong mạng nội bộ Docker.
   - Gateway xóa sạch các header `x-user-*`, `x-internal-secret` từ bên ngoài, chặn mọi đường dẫn `/internal`, xác thực chữ ký JWT đồng thời kiểm tra trạng thái `active` thời gian thực bên `Auth Service` trước khi gán ngữ cảnh người dùng.
