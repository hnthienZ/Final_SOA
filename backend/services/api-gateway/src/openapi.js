'use strict';

const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'ATELIER Fashion E-Commerce — SOA Microservices API',
    version: '2.0.0',
    description:
      'API Contract tập trung tại API Gateway (định tuyến, xác thực JWT, phân quyền RBAC ROLE_USER / ROLE_ADMIN cho 5 Core Microservices: Auth, Product, Inventory, Order & Cart, Payment & Notification).',
  },
  servers: [{ url: '/', description: 'Current Gateway / Reverse Proxy Origin' }],
  tags: [
    { name: 'System', description: 'Kiểm tra sức khỏe toàn hệ thống' },
    { name: 'Auth & Identity', description: 'Đăng ký, đăng nhập, hồ sơ, sổ địa chỉ và quản trị khách hàng' },
    { name: 'Catalog & Product', description: 'Danh mục, sản phẩm, bộ lọc biến thể và upload ảnh Cloudinary' },
    { name: 'Inventory', description: 'Tồn kho theo SKU, nhập/xuất kho và lịch sử biến động' },
    { name: 'Cart & Order', description: 'Giỏ hàng Redis, đặt hàng, theo dõi/duyệt đơn và báo cáo doanh thu' },
    { name: 'Payment & Notification', description: 'Cổng thanh toán VNPay Sandbox, đối soát và lịch sử email' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
  },
  paths: {
    '/api/health': {
      get: { tags: ['System'], summary: 'Trạng thái Gateway và 5 Microservices', responses: { 200: { description: 'OK' } } },
    },
    '/api/auth/register': {
      post: {
        tags: ['Auth & Identity'],
        summary: 'Đăng ký tài khoản khách hàng',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['name', 'email', 'password'],
                properties: {
                  name: { type: 'string', example: 'Trần Thu Hà' },
                  email: { type: 'string', example: 'thuha@example.com' },
                  password: { type: 'string', example: '123456' },
                  phone: { type: 'string', example: '0909111222' },
                },
              },
            },
          },
        },
        responses: { 201: { description: 'Created' }, 409: { description: 'Email đã tồn tại' } },
      },
    },
    '/api/auth/login': {
      post: {
        tags: ['Auth & Identity'],
        summary: 'Đăng nhập nhận JWT Token',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'password'],
                properties: {
                  email: { type: 'string', example: 'customer@shop.com' },
                  password: { type: 'string', example: '123456' },
                },
              },
            },
          },
        },
        responses: { 200: { description: 'JWT + User' }, 401: { description: 'Sai thông tin' }, 403: { description: 'Tài khoản khóa' } },
      },
    },
    '/api/users/me': {
      get: { tags: ['Auth & Identity'], security: [{ bearerAuth: [] }], summary: 'Lấy thông tin cá nhân', responses: { 200: { description: 'OK' } } },
      put: { tags: ['Auth & Identity'], security: [{ bearerAuth: [] }], summary: 'Cập nhật họ tên và điện thoại', responses: { 200: { description: 'OK' } } },
    },
    '/api/users/me/addresses': {
      get: { tags: ['Auth & Identity'], security: [{ bearerAuth: [] }], summary: 'Danh sách sổ địa chỉ giao hàng', responses: { 200: { description: 'OK' } } },
      post: { tags: ['Auth & Identity'], security: [{ bearerAuth: [] }], summary: 'Thêm địa chỉ nhận hàng', responses: { 201: { description: 'Created' } } },
    },
    '/api/categories': {
      get: { tags: ['Catalog & Product'], summary: 'Danh sách danh mục kèm số lượng sản phẩm', responses: { 200: { description: 'OK' } } },
    },
    '/api/products': {
      get: {
        tags: ['Catalog & Product'],
        summary: 'Tìm kiếm, lọc và phân trang sản phẩm',
        parameters: [
          { name: 'search', in: 'query', schema: { type: 'string' } },
          { name: 'category', in: 'query', schema: { type: 'string' } },
          { name: 'size', in: 'query', schema: { type: 'string', enum: ['S', 'M', 'L', 'XL', 'OS'] } },
          { name: 'color', in: 'query', schema: { type: 'string' } },
          { name: 'minPrice', in: 'query', schema: { type: 'number' } },
          { name: 'maxPrice', in: 'query', schema: { type: 'number' } },
          { name: 'sort', in: 'query', schema: { type: 'string', enum: ['newest', 'price_asc', 'price_desc', 'name'] } },
          { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 12 } },
        ],
        responses: { 200: { description: 'Paginated products' } },
      },
    },
    '/api/products/facets': {
      get: { tags: ['Catalog & Product'], summary: 'Tập hợp size, màu sắc và khoảng giá hiện có', responses: { 200: { description: 'OK' } } },
    },
    '/api/products/{id}': {
      get: {
        tags: ['Catalog & Product'],
        summary: 'Chi tiết sản phẩm theo ID, mã SP hoặc slug',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: { description: 'Product' }, 404: { description: 'Not found' } },
      },
    },
    '/api/inventory/{productId}': {
      get: {
        tags: ['Inventory'],
        summary: 'Trạng thái tồn kho khả dụng theo từng biến thể (cache Redis)',
        parameters: [{ name: 'productId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: { description: 'SKU availability list' } },
      },
    },
    '/api/cart': {
      get: { tags: ['Cart & Order'], security: [{ bearerAuth: [] }], summary: 'Xem giỏ hàng hiện tại trên Redis', responses: { 200: { description: 'Cart' } } },
      delete: { tags: ['Cart & Order'], security: [{ bearerAuth: [] }], summary: 'Làm trống giỏ hàng', responses: { 200: { description: 'Empty cart' } } },
    },
    '/api/cart/items': {
      post: { tags: ['Cart & Order'], security: [{ bearerAuth: [] }], summary: 'Thêm sản phẩm vào giỏ', responses: { 200: { description: 'Updated cart' } } },
      put: { tags: ['Cart & Order'], security: [{ bearerAuth: [] }], summary: 'Cập nhật số lượng trong giỏ', responses: { 200: { description: 'Updated cart' } } },
    },
    '/api/orders': {
      get: { tags: ['Cart & Order'], security: [{ bearerAuth: [] }], summary: 'Danh sách đơn hàng của tôi', responses: { 200: { description: 'Orders' } } },
      post: { tags: ['Cart & Order'], security: [{ bearerAuth: [] }], summary: 'Đặt hàng (giữ chỗ tồn kho đồng bộ + phát event OrderCreated)', responses: { 201: { description: 'Order created' }, 409: { description: 'Hết hàng' } } },
    },
    '/api/orders/{id}/cancel': {
      post: {
        tags: ['Cart & Order'],
        security: [{ bearerAuth: [] }],
        summary: 'Khách hàng hủy đơn đang chờ xác nhận',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: { description: 'Cancelled' } },
      },
    },
    '/api/payments/vnpay/create': {
      post: { tags: ['Payment & Notification'], security: [{ bearerAuth: [] }], summary: 'Khởi tạo URL thanh toán VNPay Sandbox ký HMAC-SHA512', responses: { 201: { description: 'Payment URL' } } },
    },
    '/api/payments/vnpay/return': {
      get: { tags: ['Payment & Notification'], summary: 'Xác thực chữ ký vnp_SecureHash khi VNPay redirect về', responses: { 200: { description: 'Verification result' } } },
    },
    '/api/notifications': {
      get: { tags: ['Payment & Notification'], security: [{ bearerAuth: [] }], summary: 'Danh sách thông báo đơn hàng & biên lai của khách', responses: { 200: { description: 'Notifications' } } },
    },
    '/api/admin/reports/summary': {
      get: { tags: ['Cart & Order'], security: [{ bearerAuth: [] }], summary: '[ADMIN] Báo cáo doanh thu, AOV, biểu đồ ngày và top sản phẩm', responses: { 200: { description: 'Report' } } },
    },
    '/api/admin/orders': {
      get: { tags: ['Cart & Order'], security: [{ bearerAuth: [] }], summary: '[ADMIN] Danh sách và lọc đơn hàng toàn hệ thống', responses: { 200: { description: 'Paginated orders' } } },
    },
    '/api/admin/orders/{id}/status': {
      patch: {
        tags: ['Cart & Order'],
        security: [{ bearerAuth: [] }],
        summary: '[ADMIN] Duyệt đơn, chuyển giao hàng, hoàn tất hoặc hủy đơn',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: { description: 'Updated order' } },
      },
    },
    '/api/admin/products': {
      get: { tags: ['Catalog & Product'], security: [{ bearerAuth: [] }], summary: '[ADMIN] Danh sách sản phẩm quản trị', responses: { 200: { description: 'Products' } } },
      post: { tags: ['Catalog & Product'], security: [{ bearerAuth: [] }], summary: '[ADMIN] Tạo sản phẩm mới kèm biến thể size/màu', responses: { 201: { description: 'Created' } } },
    },
    '/api/admin/uploads': {
      post: { tags: ['Catalog & Product'], security: [{ bearerAuth: [] }], summary: '[ADMIN] Upload ảnh lên Cloudinary / Local Media', responses: { 201: { description: 'Uploaded URL' } } },
    },
    '/api/admin/inventory': {
      get: { tags: ['Inventory'], security: [{ bearerAuth: [] }], summary: '[ADMIN] Quản lý tồn kho theo SKU', responses: { 200: { description: 'Stock rows' } } },
    },
    '/api/admin/inventory/receipts': {
      post: { tags: ['Inventory'], security: [{ bearerAuth: [] }], summary: '[ADMIN] Lập phiếu nhập kho', responses: { 201: { description: 'Receipt recorded' } } },
    },
    '/api/admin/inventory/issues': {
      post: { tags: ['Inventory'], security: [{ bearerAuth: [] }], summary: '[ADMIN] Lập phiếu xuất kho', responses: { 201: { description: 'Issue recorded' } } },
    },
    '/api/admin/payments': {
      get: { tags: ['Payment & Notification'], security: [{ bearerAuth: [] }], summary: '[ADMIN] Đối soát giao dịch thanh toán', responses: { 200: { description: 'Payments' } } },
    },
    '/api/admin/users': {
      get: { tags: ['Auth & Identity'], security: [{ bearerAuth: [] }], summary: '[ADMIN] Danh sách khách hàng', responses: { 200: { description: 'Customers' } } },
    },
  },
};

function renderSwaggerUi(specUrl = '/api/openapi.json') {
  return `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>ATELIER SOA — API Documentation (OpenAPI 3.0)</title>
  <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5.18.2/swagger-ui.css" />
  <style>body{margin:0;background:#fafafa}.topbar{display:none}</style>
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="https://unpkg.com/swagger-ui-dist@5.18.2/swagger-ui-bundle.js"></script>
  <script>
    window.ui = SwaggerUIBundle({
      url: '${specUrl}',
      dom_id: '#swagger-ui',
      deepLinking: true,
      persistAuthorization: true
    });
  </script>
</body>
</html>`;
}

module.exports = { openApiSpec, renderSwaggerUi };
