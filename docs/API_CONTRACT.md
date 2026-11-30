# API Contract & Event JSON

Mọi request từ trình duyệt đi qua **API Gateway** với tiền tố `/api` (Nginx của frontend proxy `/api/*` → `api-gateway:8000`).
Swagger UI: `http://localhost:8010/api/docs` (hoặc `http://localhost:3010/api/docs`).

- Xác thực: `Authorization: Bearer <JWT>`; JWT chứa `id, email, name, role (ADMIN|CUSTOMER), scope (ROLE_ADMIN|ROLE_USER)`.
- Lỗi luôn có dạng `{ "error": "Thông điệp tiếng Việt", "code"?: "MACHINE_CODE" }`.
- Mã lỗi chung: `400` dữ liệu sai, `401` chưa đăng nhập/token sai, `403` không đủ quyền/tài khoản khóa, `404` không tìm thấy, `409` xung đột nghiệp vụ (hết hàng, sai trạng thái), `429` quá nhiều request, `502/503` service phụ thuộc không khả dụng.
- Phân quyền tại Gateway: **Public** (không cần token) · **User** (`ROLE_USER` hoặc `ROLE_ADMIN`) · **Admin** – toàn bộ `/api/admin/*` yêu cầu `ROLE_ADMIN`. Gateway chặn mọi đường dẫn chứa `/internal`.

## 1. Identity & Auth Service (`auth_db`)

| Method | Path | Quyền | Body / Query | Response |
|---|---|---|---|---|
| POST | `/api/auth/register` | Public | `{name,email,password,phone?}` | `201 {token,user}` |
| POST | `/api/auth/login` | Public | `{email,password}` | `{token,user}` (401 sai, 403 bị khóa) |
| GET | `/api/users/me` | User | – | `User` |
| PUT | `/api/users/me` | User | `{name,phone}` | `User` |
| PUT | `/api/users/me/password` | User | `{currentPassword,newPassword}` | `{updated:true}` |
| GET | `/api/users/me/addresses` | User | – | `Address[]` |
| POST | `/api/users/me/addresses` | User | `{recipient,phone,line,isDefault?}` | `201 Address` |
| PUT | `/api/users/me/addresses/:id` | User | `{recipient,phone,line,isDefault?}` | `Address` |
| DELETE | `/api/users/me/addresses/:id` | User | – | `{deleted:true}` |
| GET | `/api/admin/users` | Admin | `?search=` | `AdminUser[]` |
| PATCH | `/api/admin/users/:id/status` | Admin | `{active:boolean}` | `{id,active}` |

```ts
User      = { id:number, email, name, phone, role:'ADMIN'|'CUSTOMER', createdAt }
Address   = { id:number, recipient, phone, line, isDefault:boolean, createdAt }
AdminUser = User & { active:boolean, addressCount:number }
```

## 2. Product & Catalog Service (`product_db` – MongoDB)

| Method | Path | Quyền | Body / Query | Response |
|---|---|---|---|---|
| GET | `/api/categories` | Public | – | `Category[]` |
| GET | `/api/products` | Public | `?search&category&size&color&minPrice&maxPrice&sort=newest\|price_asc\|price_desc\|name&page=1&limit=12` | `{items:Product[],total,page,pages}` |
| GET | `/api/products/facets` | Public | – | `{sizes:string[],colors:{name,hex}[],minPrice,maxPrice}` |
| GET | `/api/products/:id` | Public | – | `Product` |
| GET | `/api/media/:file` | Public | – | ảnh upload khi chưa cấu hình Cloudinary |
| GET | `/api/admin/products` | Admin | `?search&category` | `Product[]` (gồm sản phẩm ẩn) |
| POST | `/api/admin/products` | Admin | `ProductInput` | `201 Product` |
| PUT | `/api/admin/products/:id` | Admin | `ProductInput` | `Product` |
| DELETE | `/api/admin/products/:id` | Admin | – | `{deleted:true}` |
| POST | `/api/admin/categories` | Admin | `{name,description?}` | `201 Category` |
| PUT | `/api/admin/categories/:id` | Admin | `{name,description?}` | `Category` |
| DELETE | `/api/admin/categories/:id` | Admin | – | `{deleted:true}` (409 nếu còn sản phẩm) |
| POST | `/api/admin/uploads` | Admin | `multipart/form-data`, field `file` (ảnh ≤ 5MB) | `201 {url,provider:'cloudinary'\|'local',publicId}` |

```ts
Category     = { _id, name, slug, description, productCount:number }
Variant      = { sku, size:'S'|'M'|'L'|'XL'|'OS', color, colorHex }
Product      = { _id, code, name, slug, category, price, description, material, image, images:string[], variants:Variant[], active:boolean, createdAt, updatedAt }
ProductInput = { code?, name, category, price, description?, material?, images:string[], variants:{size,color}[], active? }
```
SKU = `MÃ_SP-SIZE-MÀU` (ví dụ `ATL-AL01-M-DEN`).

## 3. Inventory Service (`inventory_db` + Redis cache)

| Method | Path | Quyền | Body / Query | Response |
|---|---|---|---|---|
| GET | `/api/inventory/:productId` | Public | – | `{sku,size,color,available,inStock}[]` (cache Redis) |
| GET | `/api/admin/inventory` | Admin | `?search&status=all\|low\|out` | `StockRow[]` |
| GET | `/api/admin/inventory/summary` | Admin | – | `{skuCount,totalUnits,reservedUnits,lowCount,outCount}` |
| POST | `/api/admin/inventory/receipts` | Admin | `{items:[{productId,size,color,quantity}],note?}` | `201 {received:n}` – **nhập kho** |
| POST | `/api/admin/inventory/issues` | Admin | `{items:[{productId,size,color,quantity}],note?}` | `201 {issued:n}` – **xuất kho** (409 nếu vượt số khả dụng) |
| PUT | `/api/admin/inventory/threshold` | Admin | `{productId,size,color,threshold}` | `StockRow` |
| GET | `/api/admin/inventory/movements` | Admin | `?productId&limit=200` | `Movement[]` |
| POST | `/internal/reserve` | nội bộ | `{orderId,items}` | giữ chỗ (Order → Inventory, đồng bộ) |
| POST | `/internal/release` | nội bộ | `{orderId}` | bù trừ khi tạo đơn lỗi |

```ts
StockRow = { productId, sku, size, color, quantity, reserved, available, threshold, updatedAt }
Movement = { id, productId, sku, size, color, delta, quantityAfter, reason:'RECEIPT'|'ISSUE'|'ORDER_COMMIT'|'ORDER_RETURN'|'ADJUSTMENT', reference, note, actor, createdAt }
```

## 4. Order & Cart Service (`order_db` + Redis cart)

| Method | Path | Quyền | Body / Query | Response |
|---|---|---|---|---|
| GET | `/api/cart` | User | – | `Cart` |
| POST | `/api/cart/items` | User | `{productId,size,color,quantity}` | `Cart` (cộng dồn; 409 nếu vượt tồn) |
| PUT | `/api/cart/items` | User | `{productId,size,color,quantity}` | `Cart` (đặt số lượng; 0 = xóa) |
| DELETE | `/api/cart/items/:key` | User | `key = encodeURIComponent(productId|size|color)` | `Cart` |
| DELETE | `/api/cart` | User | – | `Cart` rỗng |
| POST | `/api/orders` | User | `{shipping:{recipient,phone,line},paymentMethod:'COD'\|'VNPAY',note?}` | `201 Order` – lấy item từ giỏ Redis |
| GET | `/api/orders` | User | – | `Order[]` của chính user |
| GET | `/api/orders/:id` | User (chủ đơn) | – | `Order` (kèm `history`) |
| POST | `/api/orders/:id/cancel` | User (chủ đơn) | `{reason?}` | `Order` (chỉ khi `PENDING`) |
| GET | `/api/admin/orders` | Admin | `?status&search&page&limit` | `{items:Order[],total,page,pages}` |
| GET | `/api/admin/orders/:id` | Admin | – | `Order` |
| PATCH | `/api/admin/orders/:id/status` | Admin | `{status,note?}` | `Order` |
| GET | `/api/admin/reports/summary` | Admin | `?days=30` | `Report` |

```ts
CartItem = { key, productId, name, code, image, size, color, sku, price, quantity, lineTotal, available }
Cart     = { items:CartItem[], subtotal, shippingFee, total, count }
Order    = { id, code, userId, userEmail, customerName, phone, shippingAddress,
             status:'PENDING'|'CONFIRMED'|'SHIPPING'|'COMPLETED'|'CANCELLED',
             paymentMethod:'COD'|'VNPAY', paymentStatus:'UNPAID'|'PAID'|'FAILED'|'REFUNDED',
             subtotal, shippingFee, total, note, cancelReason, createdAt, updatedAt,
             items:{productId,productName,image,sku,size,color,unitPrice,quantity,lineTotal}[],
             history?:{fromStatus,toStatus,actor,note,createdAt}[] }
Report   = { totals:{orders,revenue,avgOrderValue,pending,confirmed,shipping,completed,cancelled},
             revenueByDay:{date,revenue,orders}[], statusBreakdown:{status,count}[],
             paymentMethods:{method,count,revenue}[], topProducts:{productId,productName,image,quantity,revenue}[] }
```
Phí ship: miễn phí khi tạm tính ≥ 500.000đ, ngược lại 30.000đ.
Máy trạng thái: `PENDING → CONFIRMED → SHIPPING → COMPLETED`; `PENDING|CONFIRMED → CANCELLED`. Customer chỉ hủy khi `PENDING`. Đơn VNPay chưa thanh toán quá `PAYMENT_TIMEOUT_MINUTES` (mặc định 15) bị hệ thống tự hủy để trả hàng giữ chỗ.

## 5. Payment & Notification Service (`payment_db`)

| Method | Path | Quyền | Body / Query | Response |
|---|---|---|---|---|
| POST | `/api/payments/vnpay/create` | User (chủ đơn) | `{orderId,bankCode?,returnUrl}` | `{paymentUrl,txnRef,mode:'sandbox'\|'simulator'}` |
| GET | `/api/payments/vnpay/return` | Public (verify chữ ký) | các tham số `vnp_*` VNPay trả về | `VnpResult` |
| GET | `/api/payments/vnpay/ipn` | Public (VNPay server gọi) | các tham số `vnp_*` | `{RspCode,Message}` |
| GET | `/api/payments/vnpay/sandbox` | Public | trang giả lập cổng VNPay khi chưa có TMN code thật | HTML |
| GET | `/api/payments/my` | User | – | `Payment[]` |
| GET | `/api/notifications` | User | – | `Notification[]` |
| GET | `/api/admin/payments` | Admin | `?status&method` | `Payment[]` (đối soát) |
| GET | `/api/admin/payments/summary` | Admin | – | `{byStatus:{status,count,amount}[],byMethod:{method,count,amount}[],paidAmount,refundedAmount}` |
| GET | `/api/admin/notifications` | Admin | – | `Notification[]` (nhật ký email) |

```ts
Payment      = { id, orderId, orderCode, userEmail, amount, method:'COD'|'VNPAY', status:'PENDING'|'UNPAID'|'PAID'|'FAILED'|'REFUNDED', txnRef, bankCode, transactionNo, responseCode, paidAt, createdAt }
VnpResult    = { success:boolean, orderId, orderCode, txnRef, amount, responseCode, message, bankCode, transactionNo, payDate }
Notification = { id, type, subject, userEmail, orderId, orderCode, channel:'EMAIL', status:'SENT'|'FAILED', error, createdAt }
```

Tham số trả về frontend: VNPay redirect trình duyệt về `returnUrl` = `<origin>/payment/vnpay-return?vnp_...`; trang này gọi `GET /api/payments/vnpay/return?<cùng query>` để backend xác minh `vnp_SecureHash` (HMAC-SHA512) và cập nhật trạng thái.

## 6. Hệ thống

| Method | Path | Quyền | Response |
|---|---|---|---|
| GET | `/api/health` | Public | `{status:'UP'\|'DEGRADED',gateway:'UP',services:{auth,product,inventory,order,payment:{status,latencyMs,details?}}}` |
| GET | `/api/docs` | Public | Swagger UI (OpenAPI 3) |
| GET | `/metrics` (mỗi service) | mạng Docker | Prometheus exposition |

## 7. Event JSON (RabbitMQ)

Exchange `fashion.events` (topic, durable). Mỗi consumer có queue riêng, retry tối đa 5 lần rồi chuyển vào dead-letter queue `fashion.events.dlq`. Producer dùng **transactional outbox**; consumer **idempotent** theo `eventId`.

| Routing key | Producer | Consumer |
|---|---|---|
| `order.created` | Order | Payment & Notification (tạo bản ghi COD, email "đã nhận đơn") |
| `order.confirmed` | Order (Admin duyệt **hoặc** thanh toán thành công) | Inventory (trừ kho thật), Notification (email hóa đơn) |
| `order.shipping` / `order.completed` | Order | Notification; Payment (COD → PAID khi hoàn tất) |
| `order.cancelled` | Order | Inventory (trả giữ chỗ / hoàn kho), Payment (hoàn tiền VNPay nếu đã thu), Notification |
| `payment.success` / `payment.failed` / `payment.refunded` | Payment | Order (cập nhật `paymentStatus`, tự duyệt đơn khi success), Notification |
| `catalog.product.upserted` / `catalog.product.deleted` | Product | Inventory (khởi tạo / ẩn SKU) |

```json
{
  "eventId": "9b1c…", "event": "order.confirmed", "occurredAt": "2026-11-29T13:00:00.000Z",
  "orderId": "uuid", "orderCode": "ATL-261129-4F2A", "userId": "2", "userEmail": "customer@shop.com",
  "customerName": "Khách hàng Demo", "shippingAddress": "…", "paymentMethod": "VNPAY", "paymentStatus": "PAID",
  "subtotal": 970000, "shippingFee": 0, "total": 970000, "previousStatus": "PENDING", "actor": "system:payment", "reason": null,
  "items": [{ "productId": "…", "productName": "Áo Len Cổ Lọ", "sku": "ATL-AL01-M-BE", "size": "M", "color": "Be", "unitPrice": 485000, "quantity": 2 }]
}
```
```json
{ "eventId": "…", "event": "payment.success", "occurredAt": "…", "paymentId": "uuid", "orderId": "uuid", "orderCode": "ATL-…",
  "userEmail": "…", "amount": 970000, "method": "VNPAY", "txnRef": "…", "transactionNo": "14123456", "bankCode": "NCB" }
```
