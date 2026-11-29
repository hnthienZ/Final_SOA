# Báo cáo cuối kỳ và kịch bản bảo vệ

Tài liệu này là khung trình bày và kịch bản demo bám theo mã nguồn hiện tại. Hãy thay tên sinh viên, MSSV, nhóm và thời lượng theo yêu cầu của lớp. Không trình bày các phần được ghi là giới hạn như tính năng production.

## 1. Tóm tắt đồ án

**Đề tài:** Xây dựng hệ thống bán lẻ thời trang trực tuyến theo SOA/Microservices.

**Mục tiêu:** Tách các miền nghiệp vụ thành service có trách nhiệm và dữ liệu riêng; cung cấp luồng mua hàng Customer, quản trị Admin, tích hợp đồng bộ REST và bất đồng bộ RabbitMQ; đóng gói bằng Docker Compose và theo dõi bằng Prometheus/Grafana.

**Phạm vi kỹ thuật đã triển khai:** React + Nginx; API Gateway; năm service nghiệp vụ Auth, Product, Inventory, Order & Cart, Payment & Notification; PostgreSQL, MongoDB, Redis, RabbitMQ; Prometheus và Grafana.

**Lưu ý về cách gọi:** API Gateway là lớp hạ tầng, không tính là một miền nghiệp vụ. Payment và Notification hiện được gộp trong một service. Đây là năm service nghiệp vụ đúng theo mã nguồn; không nói hệ thống có sáu service nghiệp vụ độc lập.

## 2. Gợi ý nội dung slide và lời trình bày (8–10 phút)

### Slide 1 — Bài toán và mục tiêu (45 giây)

> Nhóm em xây dựng cửa hàng thời trang trực tuyến có hai vai trò Customer và Admin. Mục tiêu của đồ án không chỉ là làm giao diện mua hàng mà là thể hiện kiến trúc hướng dịch vụ: tách miền nghiệp vụ, dữ liệu riêng, giao tiếp qua REST và sự kiện, đồng thời có thể triển khai và giám sát bằng Docker.

Nêu nhanh các use case: khách tìm/lọc sản phẩm, chọn biến thể, đặt hàng và theo dõi; quản trị viên quản lý catalog, tồn kho và xử lý đơn.

### Slide 2 — Phân tích và thiết kế (1 phút)

Trình bày tác nhân Customer/Admin, các yêu cầu chức năng chính, ERD khái niệm và bảng đối chiếu yêu cầu với service. Dẫn chiếu [PROJECT_ANALYSIS.md](PROJECT_ANALYSIS.md).

> Mỗi service sở hữu dữ liệu của miền mình. Các ID như productId và userId được dùng làm tham chiếu nghiệp vụ giữa service; không tạo khóa ngoại xuyên database. Nhờ vậy các miền không truy vấn trực tiếp cơ sở dữ liệu của nhau.

### Slide 3 — Kiến trúc và trách nhiệm service (1 phút)

Chiếu sơ đồ ở [ARCHITECTURE.md](ARCHITECTURE.md), giải thích Gateway, năm service nghiệp vụ, từng database và hạ tầng.

> Gateway là cửa vào chung, xác thực JWT, áp dụng quyền và định tuyến. Auth quản lý tài khoản; Product quản lý catalog; Inventory là nguồn dữ liệu chuẩn về SKU và tồn; Order quản lý giỏ/đơn; Payment quản lý giao dịch mô phỏng và lịch sử notification. PostgreSQL phù hợp dữ liệu giao dịch; MongoDB linh hoạt cho thuộc tính catalog; Redis phục vụ truy cập giỏ nhanh.

### Slide 4 — REST checkout và tính nhất quán tồn kho (1 phút)

Đi theo sequence checkout trong tài liệu kiến trúc.

> Khi khách đặt hàng, Order kiểm tra lại sản phẩm và giá từ Product Service, không tin giá do trình duyệt gửi. Order gọi Inventory đồng bộ để giữ chỗ SKU bằng cập nhật có điều kiện trong transaction. Chỉ sau khi giữ chỗ thành công, Order mới ghi đơn PENDING. Nếu ghi đơn lỗi, hệ thống gọi bù để giải phóng giữ chỗ. Cách này giúp từ chối khi hết hàng và giảm nguy cơ bán vượt tồn.

### Slide 5 — RabbitMQ, outbox và chịu lỗi (1 phút)

> Khi đơn được duyệt hoặc hủy, trạng thái và sự kiện được ghi cùng transaction vào outbox. Worker publish message bền vững lên RabbitMQ. Inventory xử lý trừ hoặc hoàn phần giữ chỗ; Payment & Notification lưu lịch sử và ghi hóa đơn mô phỏng. Consumer xác nhận message sau khi xử lý, reconnect khi broker gián đoạn, và eventId giúp bỏ qua sự kiện xử lý lặp. Đây là giao nhận at-least-once kết hợp xử lý idempotent, không phải cam kết exactly-once.

Chiếu RabbitMQ Management và chỉ ra queue, số consumer và message nếu có.

### Slide 6 — Bảo mật và phân quyền (45 giây)

> Người dùng đăng nhập nhận JWT. Gateway xác thực token, kiểm tra trạng thái tài khoản và role; thao tác quản trị yêu cầu ADMIN. Order còn kiểm tra quyền sở hữu khi khách xem hoặc hủy đơn. Các database và service nghiệp vụ không mở cổng trực tiếp ra máy host; trình duyệt gọi Gateway qua đường dẫn cùng origin.

Có thể minh họa customer gọi API Admin nhận HTTP 403 bằng smoke test.

### Slide 7 — Triển khai và giám sát (1 phút)

> Docker Compose khởi động database, broker và cache trước; các service có health check/retry; Gateway và frontend khởi động sau khi các dependency sẵn sàng. Volume giữ dữ liệu khi container dừng. Prometheus scrape metrics HTTP của Gateway và năm service; Grafana hiển thị request rate, lỗi 5xx, p95 latency, memory, uptime và active requests.

Mở Grafana dashboard và Prometheus Targets. Nhắc dashboard cần có sáu target UP: Gateway cùng năm service nghiệp vụ.

### Slide 8 — Kết luận và giới hạn (45 giây)

> Đồ án thể hiện phân tách service, database-per-service, giao tiếp đồng bộ và bất đồng bộ, phân quyền, container hóa và quan sát hệ thống. Thanh toán VietQR hiện tạo mã theo tổng tiền và xác nhận thủ công để demo, chưa đối soát webhook ngân hàng. Notification được lưu và ghi console, chưa gửi email thật. Các bước tiếp theo là tích hợp cổng thanh toán/email thật, bổ sung alerting, tracing, unit test và kiểm thử tải.

## 3. Flow demo trực tiếp (5–7 phút)

### Chuẩn bị

1. Mở Docker Desktop và PowerShell tại thư mục có `docker-compose.yml`.
2. Kiểm tra stack:

   ```powershell
   docker compose ps
   ```

   Chờ các database, RabbitMQ, Redis, service, Gateway và Frontend ở trạng thái healthy/running. `db-bootstrap` có thể `Exited (0)` vì là tác vụ chạy một lần.

3. Mở các trang: [Cửa hàng](http://localhost:3010), [Gateway health](http://localhost:8010/health), [RabbitMQ](http://localhost:15672), [Prometheus Targets](http://localhost:9091/targets), [Grafana](http://localhost:3001).
4. Đăng nhập demo: Customer `customer@shop.com` / `123456`; Admin `admin@shop.com` / `123456`. Dùng cửa sổ thường cho Customer và cửa sổ ẩn danh cho Admin để giữ hai phiên độc lập.
5. Chọn một SKU đang còn hàng. Đơn demo sẽ tạo dữ liệu thật trong volume; xác nhận đơn sẽ làm giảm tồn kho. Không dùng `docker compose down -v` khi cần giữ dữ liệu.

### Trình tự demo

| Bước | Thao tác | Giải thích cho giảng viên |
|---|---|---|
| 1 | Mở cửa hàng, tìm/lọc sản phẩm, mở chi tiết, chọn màu/size còn hàng | Catalog do Product Service cung cấp; số lượng SKU đến từ Inventory. |
| 2 | Thêm giỏ, mở checkout, nhập người nhận/địa chỉ/số điện thoại, chọn COD | Cart theo tài khoản; checkout gửi thông tin giao hàng và lựa chọn thanh toán. |
| 3 | Đặt đơn và mở trang theo dõi | Gateway định tuyến; Order xác thực giá và biến thể, gọi Inventory giữ hàng; đơn mới ở PENDING. |
| 4 | Trong cửa sổ Admin mở danh sách đơn, duyệt đơn | Gateway kiểm tra ADMIN; Order cập nhật trạng thái và ghi event vào outbox. |
| 5 | Mở RabbitMQ và log service | Event được giao cho Inventory và Payment & Notification; tồn kho chuyển từ reserved sang đã bán, notification/hóa đơn mô phỏng được ghi. |
| 6 | Mở Grafana dashboard/Prometheus Targets | Chỉ ra metrics và các service đang được scrape. |
| 7 (tùy chọn) | Tạo đơn Online/VietQR | QR chứa số tiền order authoritative; thao tác “đã thanh toán” hiện là mô phỏng thủ công, không phải xác nhận từ ngân hàng. |

**Khuyến nghị demo:** Chạy một đơn COD trước để thể hiện đơn hàng, quyền Admin và event. VietQR chỉ trình bày nếu cấu hình `.env` đã có thông tin ngân hàng demo; không cần nhập thông tin ngân hàng thật.

### Demo dự phòng nếu giao diện gặp lỗi

- Dùng `GET http://localhost:8010/health` để chứng minh Gateway và service health.
- Dùng `GET http://localhost:8010/api/products` để chứng minh API catalog.
- Chạy smoke check chỉ đọc API:

  ```powershell
  powershell -ExecutionPolicy Bypass -File .\scripts\smoke-test.ps1
  ```

- Mở Grafana và RabbitMQ để trình bày phần quan sát/tích hợp. Không khởi động lại hoặc xóa volume ngay giữa buổi demo.

## 4. Sơ đồ luồng nghiệp vụ rút gọn

```text
Customer UI
  -> API Gateway (JWT/RBAC)
  -> Order Service
      -> Product Service: xác minh sản phẩm/giá/biến thể (REST)
      -> Inventory Service: reserve SKU (REST + transaction)
      -> order_db: ghi PENDING + outbox
  <- trả đơn PENDING

Admin UI -> Gateway (ADMIN) -> Order Service
  -> order_db: cập nhật trạng thái + outbox trong cùng transaction
  -> RabbitMQ (persistent event)
      -> Inventory Service: xác nhận bán hoặc giải phóng giữ chỗ
      -> Payment & Notification: lưu notification, ghi hóa đơn mô phỏng
```

## 5. Câu hỏi phản biện thường gặp

**Vì sao không dùng một database chung?** Mỗi service cần sở hữu và thay đổi schema độc lập. Service khác gọi API hoặc nhận event thay vì đọc trực tiếp dữ liệu nội bộ; trade-off là phải xử lý nhất quán phân tán.

**Vì sao checkout dùng REST nhưng duyệt đơn dùng RabbitMQ?** Checkout cần kết quả giữ hàng ngay để trả thành công hoặc từ chối cho khách. Sau khi Admin đổi trạng thái, cập nhật kho và notification có thể xử lý bất đồng bộ, giảm phụ thuộc trực tiếp giữa các consumer.

**Outbox giải quyết vấn đề gì?** Nếu ghi order thành công nhưng broker tắt, event vẫn nằm trong database và được publish lại sau khi broker phục hồi. Outbox không biến toàn hệ thống thành transaction phân tán.

**Có đảm bảo message chỉ xử lý đúng một lần không?** Không. RabbitMQ và outbox theo hướng at-least-once; consumer ghi eventId đã xử lý cùng thay đổi dữ liệu để việc nhận lại không áp dụng nghiệp vụ lần nữa.

**Nếu tạo đơn thành công nhưng bị lỗi giữa các service?** Reservation xảy ra trước; nếu ghi order thất bại thì Order gọi release bù. Nếu broker gián đoạn sau khi trạng thái commit, outbox giữ event để gửi sau.

**Giá và số lượng có tin từ trình duyệt không?** Không. Backend đọc giá/biến thể từ Product Service và tồn khả dụng từ Inventory. Cập nhật kho có điều kiện và khóa transaction.

**Thanh toán QR đã nối ngân hàng chưa?** Chưa. Đây là VietQR để trình diễn thông tin chuyển khoản và số tiền; xác nhận thanh toán được thao tác thủ công. Chưa có webhook/đối soát ngân hàng.

**Notification đã gửi email chưa?** Chưa. Service lưu lịch sử notification và in nội dung hóa đơn ra log; có thể tích hợp SMTP/provider ở giai đoạn sau.

**Hệ thống đang giám sát gì?** Prometheus thu request count, latency histogram, active requests, uptime và RSS memory từ Gateway và năm service. Grafana trực quan các chỉ số; hiện chưa cấu hình Alertmanager, tracing phân tán hay log aggregation.

## 6. Checklist trước ngày bảo vệ

- [ ] Điền tên thành viên, MSSV, mã nhóm và phân công đóng góp vào báo cáo chính thức.
- [ ] Chụp ảnh thật từ hệ thống: storefront, checkout/order, màn hình Admin, RabbitMQ queues, Grafana dashboard, Prometheus targets.
- [ ] Kiểm tra một lần đăng nhập Customer và Admin, tạo một đơn SKU có tồn, duyệt đơn và xem notification.
- [ ] Xác nhận sáu target Prometheus UP và các container cần demo đang chạy.
- [ ] Chuẩn bị slide có sơ đồ kiến trúc, ERD, sequence checkout, sequence event, bảng đối chiếu rubric và giới hạn hệ thống.
- [ ] Dùng dữ liệu demo, không công khai `.env`, secret, hay thông tin tài khoản ngân hàng cá nhân.
- [ ] Không xóa volume trước buổi bảo vệ; nếu cần dữ liệu sạch, tạo trước một môi trường demo riêng.

## 7. Tài liệu liên quan

- [Phân tích yêu cầu, Use Case và ERD](PROJECT_ANALYSIS.md)
- [Kiến trúc service và luồng tích hợp](ARCHITECTURE.md)
- [Kiểm thử và xác minh](TESTING.md)
- [Hướng dẫn chạy dự án](../README.md)
