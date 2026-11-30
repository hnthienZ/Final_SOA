# Phân Tích Yêu Cầu và Thiết Kế Hệ Thống

## 1. Thông tin đề tài & Điểm nhấn SOA

- **Tên đề tài:** Xây dựng Hệ thống Bán lẻ Thời trang trực tuyến theo Kiến trúc Hướng dịch vụ (*Fashion E-Commerce System based on SOA / Microservices*).
- **Điểm nhấn đạt chuẩn SOA:** Thay vì sử dụng một cơ sở dữ liệu nguyên khối dùng chung cho cả Admin và Khách hàng, hệ thống tách biệt hoàn toàn:
  1. **Luồng hiển thị và lọc sản phẩm tải cao** (MongoDB lưu cấu trúc biến thể linh hoạt + Redis cache trạng thái tồn kho theo sản phẩm).
  2. **Luồng xử lý đơn hàng và trừ tồn kho đòi hỏi tính nhất quán giao dịch cao** (PostgreSQL khóa dòng `SELECT ... FOR UPDATE` chống bán vượt tồn + Transactional Outbox + Event-Driven qua RabbitMQ).

---

## 2. Sơ đồ Use Case tổng thể

```mermaid
flowchart LR
  Customer([Khách hàng - Customer])
  Admin([Quản trị viên - Admin])
  VNPay([Cổng VNPay Sandbox])
  Cloudinary([Cloudinary Storage])
  SMTP([SMTP Mail Server])

  subgraph StorefrontScope[Nghiệp vụ Khách hàng]
    UC1((Đăng ký, Đăng nhập\n& Đổi mật khẩu))
    UC2((Quản lý hồ sơ\n& Sổ địa chỉ))
    UC3((Tìm kiếm, lọc Size/Màu/Giá\n& Xem tồn kho SKU))
    UC4((Quản lý Giỏ hàng\ntrên Redis))
    UC5((Đặt hàng COD / VNPay\n& Giữ chỗ tồn kho))
    UC6((Theo dõi tiến trình\n& Hủy đơn PENDING))
    UC7((Nhận Email hóa đơn\n& Xem thông báo))
  end

  subgraph AdminScope[Nghiệp vụ Quản trị]
    UC8((Quản lý Danh mục &\nSản phẩm đa biến thể))
    UC9((Nhập kho, Xuất kho\n& Cảnh báo sắp hết))
    UC10((Duyệt, Giao hàng,\nHoàn tất & Hủy đơn))
    UC11((Khóa / Mở khóa\nTài khoản khách))
    UC12((Đối soát Thanh toán\n& Báo cáo Doanh thu))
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

  UC5 --> VNPay
  UC8 --> Cloudinary
  UC7 --- SMTP
```

---

## 3. Đặc tả yêu cầu chức năng theo 5 Core Services

| STT | Microservice | Nghiệp vụ Khách hàng (`ROLE_USER`) | Nghiệp vụ Quản trị (`ROLE_ADMIN`) | Cơ sở dữ liệu riêng |
|---:|---|---|---|---|
| 1 | **Identity & Auth Service** | Đăng ký, đăng nhập JWT, cập nhật hồ sơ, đổi mật khẩu, thêm/sửa/xóa địa chỉ giao hàng mặc định. | Tìm kiếm khách hàng, khóa/mở khóa tài khoản khách hàng (RBAC). | PostgreSQL (`auth_db`) |
| 2 | **Product & Catalog Service** | Tìm kiếm từ khóa, lọc danh mục/size/màu/khoảng giá, sắp xếp, xem chi tiết ảnh & chất liệu. | CRUD danh mục, CRUD sản phẩm nhiều biến thể (`S/M/L/XL/OS` × màu), upload ảnh Cloudinary. | MongoDB (`product_db`) |
| 3 | **Inventory Service** | Xem số lượng khả dụng ("Còn X sản phẩm" / "Hết hàng") theo từng biến thể size/màu. | Lập phiếu nhập kho, lập phiếu xuất kho, chỉnh ngưỡng cảnh báo, xem lịch sử biến động SKU. | PostgreSQL (`inventory_db`) + Redis |
| 4 | **Order & Cart Service** | Thêm/sửa/xóa giỏ hàng tốc độ cao trên Redis, tạo đơn hàng, xem lịch sử trạng thái, hủy đơn `PENDING`. | Lọc đơn hàng, duyệt đơn (`CONFIRMED`), giao hàng (`SHIPPING`), hoàn tất (`COMPLETED`), hủy đơn, xem biểu đồ doanh thu. | PostgreSQL (`order_db`) + Redis |
| 5 | **Payment & Notification Service** | Thanh toán trực tuyến qua cổng VNPay Sandbox (ký HMAC-SHA512) hoặc COD; nhận email xác nhận & hóa đơn HTML. | Đối soát giao dịch thanh toán theo trạng thái/phương thức, kiểm tra nhật ký gửi email. | PostgreSQL (`payment_db`) |

---

## 4. Thiết kế Cơ sở dữ liệu độc lập cho từng Service (Database-per-Service ERD)

Mỗi microservice chỉ kết nối duy nhất vào database của riêng mình. Không tồn tại bất kỳ khóa ngoại (Foreign Key) hay câu lệnh `JOIN` nào xuyên qua hai database khác nhau; liên kết liên miền được thực hiện qua định danh nghiệp vụ (`user_id`, `product_id`, `order_id`, `sku`) thông qua REST API hoặc sự kiện RabbitMQ.

### 4.1. ERD — Identity & Auth Service (`auth_db` - PostgreSQL)

```mermaid
erDiagram
  USERS {
    serial id PK
    text email UK
    text password_hash
    text role "CUSTOMER | ADMIN"
    text name
    text phone
    boolean active
    timestamptz created_at
    timestamptz updated_at
  }
  USER_ADDRESSES {
    serial id PK
    int user_id FK
    text recipient
    text phone
    text line
    boolean is_default
    timestamptz created_at
  }
  USERS ||--o{ USER_ADDRESSES : "sở hữu"
```

### 4.2. Schema — Product & Catalog Service (`product_db` - MongoDB)

```mermaid
erDiagram
  CATEGORIES {
    objectId _id PK
    string name UK
    string slug UK
    string description
    date createdAt
  }
  PRODUCTS {
    objectId _id PK
    string code UK "VD: ATL-AL01"
    string name
    string slug
    string category "Tham chiếu tên danh mục"
    number price
    string material
    string description
    string[] images
    boolean active
    date createdAt
  }
  PRODUCT_VARIANTS {
    string sku "VD: ATL-AL01-M-BE"
    string size "S | M | L | XL | OS"
    string color
    string colorHex
  }
  CATEGORIES ||..o{ PRODUCTS : "phân loại"
  PRODUCTS ||--|{ PRODUCT_VARIANTS : "nhúng mảng variants[]"
```

### 4.3. ERD — Inventory Service (`inventory_db` - PostgreSQL + Redis Cache)

```mermaid
erDiagram
  STOCK {
    text product_id PK
    text size PK
    text color PK
    text sku
    text product_name
    int quantity "Tồn vật lý (>=0)"
    int reserved "Đang giữ chỗ (>=0, <=quantity)"
    int threshold "Ngưỡng cảnh báo"
    boolean active
    timestamptz updated_at
  }
  STOCK_RESERVATIONS {
    text order_id PK
    text product_id PK
    text size PK
    text color PK
    int quantity
    text status "RESERVED | COMMITTED | RELEASED"
    timestamptz updated_at
  }
  INVENTORY_MOVEMENTS {
    bigserial id PK
    text product_id
    text sku
    text size
    text color
    int delta
    int quantity_after
    text reason "RECEIPT | ISSUE | ORDER_COMMIT | ORDER_RETURN"
    text reference
    text note
    text actor
    timestamptz created_at
  }
  PROCESSED_EVENTS {
    text event_id PK
    text consumer PK
    timestamptz processed_at
  }
  STOCK ||--o{ STOCK_RESERVATIONS : "giữ chỗ theo SKU"
  STOCK ||--o{ INVENTORY_MOVEMENTS : "ghi sổ cái kho"
```
*Redis Cache:* Khóa `inv:product:<productId>` lưu JSON danh sách biến thể khả dụng TTL 45s và tự động xóa (invalidate) ngay khi phát sinh giữ chỗ, nhập/xuất hoặc sự kiện đơn hàng.

### 4.4. ERD — Order & Cart Service (`order_db` - PostgreSQL + Redis Cart)

```mermaid
erDiagram
  ORDERS {
    uuid id PK
    text code UK "VD: ATL-261129-4F2A"
    text user_id
    text user_email
    text customer_name
    text phone
    text shipping_address
    text status "PENDING | CONFIRMED | SHIPPING | COMPLETED | CANCELLED"
    text payment_method "COD | VNPAY"
    text payment_status "UNPAID | PAID | FAILED | REFUNDED"
    numeric subtotal
    numeric shipping_fee
    numeric total
    text note
    text cancel_reason
    timestamptz created_at
  }
  ORDER_ITEMS {
    bigserial id PK
    uuid order_id FK
    text product_id
    text product_name
    text sku
    text size
    text color
    numeric unit_price
    int quantity
    numeric line_total
  }
  ORDER_STATUS_HISTORY {
    bigserial id PK
    uuid order_id FK
    text from_status
    text to_status
    text actor
    text note
    timestamptz created_at
  }
  OUTBOX {
    bigserial id PK
    uuid event_id UK
    text routing_key
    jsonb payload
    timestamptz created_at
    timestamptz published_at
  }
  ORDERS ||--|{ ORDER_ITEMS : "bao gồm"
  ORDERS ||--|{ ORDER_STATUS_HISTORY : "lịch sử trạng thái"
```
*Redis Cart:* Khóa `cart:<userId>` lưu mảng item giỏ hàng với TTL 14 ngày để thao tác thêm/tăng/giảm phản hồi tức thời dưới vài mili-giây.

### 4.5. ERD — Payment & Notification Service (`payment_db` - PostgreSQL)

```mermaid
erDiagram
  PAYMENTS {
    uuid id PK
    text order_id UK
    text order_code
    text user_id
    text user_email
    numeric amount
    text method "COD | VNPAY"
    text status "PENDING | UNPAID | PAID | FAILED | REFUNDED"
    text txn_ref UK
    text bank_code
    text transaction_no
    text response_code
    timestamptz paid_at
    timestamptz created_at
  }
  NOTIFICATIONS {
    bigserial id PK
    text event_id UK
    text type
    text subject
    text user_email
    text order_id
    text order_code
    text channel "EMAIL"
    text status "SENT | FAILED"
    jsonb payload
    timestamptz created_at
  }
  OUTBOX {
    bigserial id PK
    uuid event_id UK
    text routing_key
    jsonb payload
    timestamptz published_at
  }
```

---

## 5. Các quy tắc nghiệp vụ cốt lõi

1. **Giá chuẩn từ Server (Zero-Trust Client Price):** `Order Service` luôn gọi sang `Product Service` lấy đơn giá hiện hành để tính `subtotal`, `shippingFee` (miễn phí từ 500.000đ, dưới mức đó là 30.000đ) và `total`.
2. **Chống bán vượt tồn (Anti-Oversell):** Tồn khả dụng `available = quantity - reserved`. Khi đặt hàng, `Inventory Service` sắp xếp danh sách SKU theo thứ tự khóa cố định rồi thực thi `SELECT ... FOR UPDATE` trong transaction; nếu bất kỳ SKU nào thiếu hàng thì toàn bộ đơn bị từ chối `409 OUT_OF_STOCK`.
3. **Tự động trừ kho & hoàn kho theo vòng đời đơn:**
   - Đặt đơn (`PENDING`): tăng `reserved`, chưa trừ `quantity` vật lý.
   - Duyệt đơn (`CONFIRMED` do Admin duyệt **hoặc** do khách thanh toán VNPay thành công): giảm đồng thời `quantity` và `reserved`, ghi lịch sử `ORDER_COMMIT`.
   - Hủy đơn khi còn `PENDING`: giải phóng `reserved`.
   - Hủy đơn khi đã `CONFIRMED`: cộng trả lại `quantity` vật lý vào kho (`ORDER_RETURN`) và nếu đơn đã thanh toán VNPay thì tự động chuyển giao dịch sang `REFUNDED`.
