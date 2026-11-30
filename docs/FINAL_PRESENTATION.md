# Nội Dung Slide Thuyết Trình, Kịch Bản Demo Trực Tiếp & Vấn Đáp

Tài liệu này được thiết kế bám sát đề cương 6 tuần và phiếu chấm điểm cuối kỳ môn **Kiến trúc Hướng Dịch vụ (504070)** để nhóm tự tin thuyết trình đạt điểm tối đa.

---

## Phần 1 — Cấu trúc Slide thuyết trình (8–10 phút)

### Slide 1: Giới thiệu đề tài & Bài toán thực tế
- **Đề tài:** Hệ thống Bán lẻ Thời trang trực tuyến **ATELIER** theo kiến trúc SOA / Microservices.
- **Hai đối tượng & hai giao diện tách biệt:**
  - **Storefront UI (`/`)** cho Khách hàng: trải nghiệm mua sắm thời trang hiện đại.
  - **Admin Dashboard (`/admin`)** cho Quản trị viên: vận hành sản phẩm, kho SKU, đơn hàng, đối soát và báo cáo doanh thu.
- **Điểm nhấn SOA:** Tách luồng đọc danh mục tải cao (MongoDB + Redis) khỏi luồng giao dịch đơn hàng & tồn kho nhất quán cao (PostgreSQL + RabbitMQ).

### Slide 2: Kiến trúc phân rã 5 Core Microservices & Polyglot Persistence
- Trình chiếu sơ đồ kiến trúc từ `docs/ARCHITECTURE.md`.
- Nhấn mạnh: **API Gateway** là lớp định tuyến và bảo vệ tập trung (`JWT` + `RBAC ROLE_USER / ROLE_ADMIN`), đứng trước **5 Core Services độc lập**, mỗi service sở hữu một database riêng (4 PostgreSQL DB + 1 MongoDB + Redis), tuyệt đối không truy vấn chéo database.

### Slide 3: Luồng giao tiếp tiêu biểu 1 — Đồng bộ REST (Đặt hàng & Giữ chỗ chống Oversell)
- Trình chiếu Sequence Diagram đặt hàng.
- Giải thích: Khi khách bấm **Đặt hàng**, `Order Service` đọc lại giá chuẩn từ `Product Service`, sau đó gọi đồng bộ `/internal/reserve` sang `Inventory Service`. `Inventory` sắp xếp khóa SKU và dùng `SELECT ... FOR UPDATE` trong transaction để giữ chỗ — ngăn chặn triệt để trường hợp 2 khách hàng cùng đặt mua chiếc áo cuối cùng. Nếu ghi đơn lỗi, hệ thống tự gọi `/internal/release` để bù trừ.

### Slide 4: Luồng giao tiếp tiêu biểu 2 — Bất đồng bộ RabbitMQ (Thanh toán / Duyệt đơn → Trừ kho & Gửi Mail)
- Trình chiếu Sequence Diagram sự kiện bất đồng bộ.
- Giải thích: Khi khách thanh toán thành công trên cổng **VNPay Sandbox (ký HMAC-SHA512)** hoặc Admin bấm **Duyệt đơn**, sự kiện `order.confirmed` được ghi qua **Transactional Outbox** và phát lên RabbitMQ exchange `fashion.events`.
  - `Inventory Service` nhận sự kiện (idempotent theo `eventId`) → tự động trừ kho vật lý.
  - `Payment & Notification Service` nhận sự kiện → gửi **email hóa đơn HTML** qua SMTP tới khách hàng.
- Khi đơn bị hủy (bởi khách hoặc Admin), sự kiện `order.cancelled` tự động giải phóng giữ chỗ hoặc hoàn trả tồn kho vật lý và chuyển giao dịch VNPay sang `REFUNDED`.

### Slide 5: Triển khai Docker Compose, Mở Internet & Giám sát Prometheus/Grafana
- Toàn bộ hạ tầng + services đóng gói bằng Docker Compose có `healthcheck` và persistent volumes.
- Mở truy cập công khai từ Internet qua **Cloudflare Quick Tunnel** hoặc **ngrok**.
- **Prometheus** thu thập metrics 15s/lần từ cả 6 HTTP apps; **Grafana Dashboard** trực quan hóa RPS, độ trễ P95, tỷ lệ lỗi 5xx, bộ nhớ RSS, thông lượng sự kiện RabbitMQ và quyết định phân quyền tại Gateway.

---

## Phần 2 — Kịch bản Demo trực tiếp trên máy (5–7 phút)

### Chuẩn bị trước giờ lên bảng
```powershell
docker compose up -d --build
powershell -ExecutionPolicy Bypass -File .\scripts\smoke-test.ps1
```
Mở sẵn các tab trình duyệt:
1. **Storefront (Cửa sổ thường):** <http://localhost:3010> (Đăng nhập `customer@shop.com` / `123456`)
2. **Admin Dashboard (Cửa sổ ẩn danh):** <http://localhost:3010/admin> (Đăng nhập `admin@shop.com` / `123456`)
3. **Hộp thư Email Mailpit:** <http://localhost:8025>
4. **Swagger API Contract:** <http://localhost:8010/api/docs>
5. **RabbitMQ Management:** <http://localhost:15672> (`shop` / `shop_secret`)
6. **Grafana Dashboard:** <http://localhost:3001> (`admin` / `atelier_local_admin`)

### 6 Bước trình diễn mạch lạc

1. **Trải nghiệm Khách hàng & Giỏ hàng Redis (1 phút):**
   - Trên Storefront, lọc sản phẩm theo **Danh mục / Size / Màu sắc**, mở trang chi tiết sản phẩm chỉ ra dòng trạng thái **"Còn X sản phẩm"** (lấy từ `Inventory Service` có cache Redis).
   - Chọn màu + size, thêm vào giỏ hàng (lưu tức thời trên Redis).
2. **Luồng khép kín Thanh toán VNPay Sandbox → Tự động trừ kho & Nhận Email (2 phút):**
   - Vào **Thanh toán**, chọn địa chỉ từ sổ địa chỉ, chọn **Cổng thanh toán VNPay Sandbox**, bấm **Đặt hàng**.
   - Trên màn hình cổng VNPay Sandbox, chọn ngân hàng **NCB**, bấm **Xác nhận thanh toán (00)** → hệ thống xác thực chữ ký `HMAC-SHA512`, báo thanh toán thành công!
   - Mở chi tiết đơn hàng: chỉ ra trạng thái đơn đã tự động chuyển sang **Đã xác nhận (`CONFIRMED`)** và **Đã thanh toán (`PAID`)** nhờ sự kiện RabbitMQ.
   - Chuyển sang tab **Mailpit (`:8025`)**: mở ngay bức email HTML **`[ATELIER] Hóa đơn xác nhận đơn hàng`** vừa được gửi tự động!
3. **Nghiệp vụ Quản trị & Hoàn kho khi Hủy đơn (1.5 phút):**
   - Sang cửa sổ **Admin Dashboard (`/admin`)**: chiếu trang **Tổng quan & Báo cáo doanh thu**, trang **Kho hàng** (chỉ ra lịch sử `ORDER_COMMIT` vừa trừ kho), sau đó lập nhanh 1 **Phiếu nhập kho**.
   - Vào **Quản lý đơn hàng**, thử bấm **Hủy đơn** trên đơn vừa xác nhận → quay lại **Kho hàng** chỉ ra dòng `ORDER_RETURN` đã tự động cộng trả lại số lượng vào kho và trang **Đối soát thanh toán** đã chuyển sang `REFUNDED`!
4. **Chứng minh Tranh chấp tồn kho & Bảo mật RBAC (1 phút):**
   - Chạy trực tiếp `node .\scripts\integration-test.mjs` trên terminal (chỉ mất vài giây): chỉ cho giảng viên thấy bài test **5 khách hàng cùng đặt mua chiếc áo cuối cùng** (`1 đơn 201`, `4 đơn 409 OUT_OF_STOCK`) và bài test chặn quyền `/api/admin/*` (`403`).
5. **Giám sát Prometheus & Grafana + Truy cập Internet (1 phút):**
   - Mở **Grafana (`:3001`)** chiếu biểu đồ Request Rate, P95 Latency, RabbitMQ Events và Gateway RBAC vừa nhảy số theo thao tác demo.
   - (Nếu giảng viên yêu cầu xem qua điện thoại/Internet): chạy `docker compose --profile internet up -d` và đọc URL `https://....trycloudflare.com` từ `docker compose logs cloudflared`.

---

## Phần 3 — Bộ câu hỏi & Đáp án Vấn đáp chuyên sâu

**Câu 1: Tại sao nhóm dùng cả PostgreSQL, MongoDB và Redis thay vì một hệ quản trị CSDL duy nhất?**  
> *Trả lời:* Đây là nguyên lý **Polyglot Persistence** trong Microservices. Quần áo thời trang có nhiều thuộc tính mô tả và mảng biến thể `size × màu` thay đổi linh hoạt, tần suất đọc/lọc rất cao nên **MongoDB** phù hợp nhất. Giỏ hàng có tần suất thêm/sửa liên tục và mang tính tạm thời nên dùng **Redis** để đạt độ trễ dưới vài mili-giây. Ngược lại, đơn hàng, tồn kho và thanh toán đòi hỏi ràng buộc toàn vẹn giao dịch ACID và khóa dòng chống tranh chấp nên dùng **PostgreSQL** riêng biệt cho từng service.

**Câu 2: Hai khách hàng bấm đặt mua chiếc áo cuối cùng cùng một thời điểm thì hệ thống xử lý thế nào để không bị âm kho?**  
> *Trả lời:* `Order Service` gọi đồng bộ `/internal/reserve` sang `Inventory Service`. Bên trong một transaction PostgreSQL, `Inventory` sắp xếp danh sách SKU theo thứ tự khóa cố định (tránh deadlock) và thực thi `SELECT quantity, reserved FROM stock WHERE ... FOR UPDATE`. Database tuần tự hóa hai giao dịch trên cùng dòng SKU đó: request đầu tiên thấy `quantity - reserved = 1` nên giữ chỗ thành công; request thứ hai ngay sau đó thấy `available = 0` nên nhận lỗi `409 OUT_OF_STOCK` ngay lập tức.

**Câu 3: Điều gì xảy ra nếu Admin bấm Duyệt đơn đúng lúc RabbitMQ bị sập?**  
> *Trả lời:* Nhóm áp dụng mẫu **Transactional Outbox**. Khi Admin duyệt đơn, `Order Service` ghi `status = 'CONFIRMED'` và chèn bản ghi sự kiện vào bảng `outbox` trong **cùng một transaction của `order_db`**, nên thao tác của Admin vẫn thành công mà không làm mất sự kiện. Ngay khi RabbitMQ khởi động lại, tiến trình `Outbox Dispatcher` quét các dòng `published_at IS NULL` và đẩy bù sự kiện lên broker dùng `ConfirmChannel`. Ở chiều ngược lại, các consumer lưu `event_id` vào bảng `processed_events` để nếu nhận lại message cũng không bao giờ trừ kho hay gửi mail lặp lần hai.

**Câu 4: API Gateway bảo vệ các service phía sau như thế nào? Người dùng có thể giả mạo header `x-user-role: ADMIN` không?**  
> *Trả lời:* Không thể. Thứ nhất, 5 microservices không mở cổng ra máy host mà chỉ nằm trong mạng nội bộ Docker, mọi request bắt buộc đi qua API Gateway. Thứ hai, ngay đầu pipeline, Gateway xóa sạch toàn bộ các header `x-user-*` và `x-internal-secret` do client gửi lên, chặn mọi URL chứa `/internal`, xác thực chữ ký JWT và đối chiếu trạng thái tài khoản đang hoạt động (`active = true`) với `Auth Service`. Chỉ khi hợp lệ và đúng `ROLE_ADMIN`, Gateway mới tự gắn header ngữ cảnh và chuyển tiếp vào `/api/admin/*`.
