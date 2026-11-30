'use strict';

const { callService } = require('../../../shared/http');
const { badRequest, conflict } = require('../../../shared/errors');

const FREE_SHIPPING_THRESHOLD = 500000;
const STANDARD_SHIPPING_FEE = 30000;

const itemKey = (productId, size, color) => `${productId}|${size}|${color}`;

function computeTotals(items) {
  const subtotal = items.reduce((sum, x) => sum + x.price * x.quantity, 0);
  const shippingFee = subtotal === 0 ? 0 : subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : STANDARD_SHIPPING_FEE;
  const count = items.reduce((sum, x) => sum + x.quantity, 0);
  return {
    items,
    subtotal,
    shippingFee,
    total: subtotal + shippingFee,
    count,
  };
}

/**
 * Chuẩn hóa danh sách mặt hàng trong giỏ bằng dữ liệu mới nhất từ Product Service
 * và kiểm tra tồn kho khả dụng từ Inventory Service.
 */
async function hydrateCartItems(rawItems, { strict = false } = {}) {
  if (!Array.isArray(rawItems) || !rawItems.length) {
    if (strict) throw badRequest('Giỏ hàng của bạn đang trống', 'EMPTY_CART');
    return [];
  }

  const merged = new Map();
  for (const raw of rawItems) {
    const productId = String(raw?.productId || '').trim();
    const size = String(raw?.size || '').trim().toUpperCase();
    const color = String(raw?.color || '').trim();
    const quantity = Number(raw?.quantity);
    if (!productId || !size || !color || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
      if (strict) throw badRequest('Thông tin sản phẩm trong giỏ không hợp lệ');
      continue;
    }
    const key = itemKey(productId, size, color);
    const prev = merged.get(key) || 0;
    const combined = prev + quantity;
    if (combined > 99) {
      if (strict) throw badRequest('Số lượng tối đa cho mỗi biến thể là 99');
      merged.set(key, 99);
    } else {
      merged.set(key, combined);
    }
  }

  const productIds = [...new Set([...merged.keys()].map((k) => k.split('|')[0]))];
  const productMap = new Map();
  const stockMap = new Map();

  await Promise.all(
    productIds.map(async (pid) => {
      try {
        const product = await callService(`${process.env.PRODUCT_URL}/products/${encodeURIComponent(pid)}`, {
          serviceName: 'Product Service',
        });
        productMap.set(pid, product);
      } catch (error) {
        if (error.status === 404 && !strict) return;
        throw error;
      }
      try {
        const inv = await callService(`${process.env.INVENTORY_URL}/inventory/${encodeURIComponent(pid)}`, {
          serviceName: 'Inventory Service',
        });
        stockMap.set(pid, inv);
      } catch (error) {
        if (strict) throw error;
        stockMap.set(pid, []);
      }
    }),
  );

  const hydrated = [];
  for (const [key, quantity] of merged.entries()) {
    const [productId, size, color] = key.split('|');
    const product = productMap.get(productId);
    if (!product || product.active === false) {
      if (strict) throw conflict('Một số sản phẩm trong giỏ không còn kinh doanh', 'PRODUCT_UNAVAILABLE');
      continue;
    }
    const variant = (product.variants || []).find(
      (v) => v.size === size && v.color.toLowerCase() === color.toLowerCase(),
    );
    if (!variant) {
      if (strict) throw conflict(`Biến thể ${size}/${color} của "${product.name}" không còn tồn tại`, 'VARIANT_UNAVAILABLE');
      continue;
    }

    const invList = stockMap.get(productId) || [];
    const invRow = invList.find(
      (s) => s.size === variant.size && s.color.toLowerCase() === variant.color.toLowerCase(),
    );
    const available = invRow ? Number(invRow.available) : 0;
    if (strict && quantity > available) {
      throw conflict(
        `Sản phẩm "${product.name}" (${variant.color} - ${variant.size}) chỉ còn ${available} sản phẩm`,
        'OUT_OF_STOCK',
        { productId, size: variant.size, color: variant.color, available },
      );
    }

    const price = Number(product.price);
    hydrated.push({
      key: itemKey(productId, variant.size, variant.color),
      productId: String(product._id),
      name: product.name,
      productName: product.name,
      code: product.code || '',
      image: product.images?.[0] || product.image || '',
      size: variant.size,
      color: variant.color,
      colorHex: variant.colorHex || '#1c1c1e',
      sku: variant.sku || '',
      price,
      unitPrice: price,
      quantity,
      lineTotal: price * quantity,
      available,
    });
  }

  if (strict && !hydrated.length) throw badRequest('Giỏ hàng không có sản phẩm hợp lệ', 'EMPTY_CART');
  return hydrated;
}

module.exports = {
  itemKey,
  computeTotals,
  hydrateCartItems,
  FREE_SHIPPING_THRESHOLD,
  STANDARD_SHIPPING_FEE,
};
