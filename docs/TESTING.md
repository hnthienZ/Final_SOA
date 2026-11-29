# Kiểm thử và chất lượng

## 1. Smoke test stack đang chạy

Chạy từ PowerShell ở thư mục gốc sau khi Compose khởi động:

~~~powershell
powershell -ExecutionPolicy Bypass -File .\scripts\smoke-test.ps1
~~~

Script không tạo đơn, không thay đổi sản phẩm/tồn kho và không sửa database. Nó xác nhận:

1. Frontend HTTP 200 và Gateway health báo đủ năm service UP.
2. Hai tài khoản demo đăng nhập được, role trả đúng.
3. Catalog có dữ liệu với ID, giá dương, biến thể hợp lệ và có category.
4. Customer bị từ chối 403 tại API chỉ dành cho Admin; Admin đọc được thống kê đơn và lịch sử kho.
5. Prometheus scrape đủ 6 HTTP apps; Grafana health endpoint phản hồi.

## 2. Kiểm tra cú pháp và bundle

~~~powershell
Get-ChildItem backend/services -Recurse -Filter *.js | ForEach-Object { node --check $_.FullName }
cd frontend
npm ci
npm run build
cd ..
docker compose config --quiet
docker compose --profile internet config --quiet
~~~

## 3. Kiểm tra giám sát

- Prometheus Targets: http://localhost:9091/targets. Job fashion-services cần có 6 target UP.
- Metrics trực tiếp qua Prometheus Graph: fashion_http_requests_total, fashion_http_request_duration_seconds_bucket, fashion_process_resident_memory_bytes.
- Grafana: http://localhost:3001. Dashboard Fashion SOA - Service Overview được provision tự động.
- RabbitMQ: http://localhost:15672. Xem queue messages/consumers; queue inventory.order_events, order.payment_events, payment_notifications.events cần có consumer khi service hoạt động.
- Có thể xem metrics của gateway trực tiếp tại http://localhost:8010/metrics. Các service không publish cổng host; Prometheus đọc chúng bên trong mạng Docker.

## 4. Kiểm thử luồng nghiệp vụ thủ công

| Thao tác | Kết quả mong đợi |
|---|---|
| Customer lọc, xem chi tiết, chọn biến thể còn hàng | Giá/ảnh/size/màu khớp catalog và tồn SKU |
| Đặt đơn với SKU hợp lệ | Order PENDING; số lượng được reserve; cart được xóa |
| Đặt đơn với SKU hết hàng | API từ chối; không sinh đơn |
| Customer truy cập Admin API | HTTP 403 |
| Admin xác nhận đơn | Event ORDER_CONFIRMED; quantity và reserved cùng giảm; notification được lưu |
| Admin hủy đơn PENDING | Event ORDER_CANCELLED; reserved được giải phóng, quantity vật lý không giảm |
| Tạo thanh toán Online | QR nếu đã cấu hình nhận đúng số tiền authoritative |
| Xem Dashboard | Request rate, p95, 5xx, memory, uptime và active requests hiển thị trong Grafana |

## 5. Kiểm thử chịu lỗi RabbitMQ

Chỉ thực hiện khi chấp nhận việc tạm ngắt broker trong môi trường demo:

1. Khởi động đủ stack và xác nhận topology/queue đã được tạo.
2. Dừng riêng broker bằng lệnh docker compose stop rabbitmq.
3. Thực hiện thao tác tạo đơn hoặc xác nhận đơn; producer lưu event trong outbox.
4. Mở broker bằng lệnh docker compose start rabbitmq.
5. Xác nhận consumer reconnect, outbox được publish và event được xử lý một lần theo event ID.

Không chạy thử quy trình này trên dữ liệu demo đang cần giữ nguyên nếu không muốn tạo đơn minh họa. Outbox bảo vệ event sau khi transaction nghiệp vụ commit; thao tác reserve/release vẫn là lời gọi đồng bộ giữa service.

## 6. Giới hạn kiểm thử

Smoke test là API integration check với stack Compose thật, không thay cho unit test toàn bộ rule. Xác nhận VietQR hiện là demo thủ công, notification chỉ được log/lưu lịch sử, chưa có email provider, alertmanager, tracing phân tán hay kiểm thử tải. Các giới hạn này được nêu để báo cáo chính xác mức hoàn thiện.
