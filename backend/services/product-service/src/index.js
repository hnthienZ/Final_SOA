'use strict';

const path = require('path');
const fs = require('fs');
const mongoose = require('mongoose');
const multer = require('multer');
const { randomUUID } = require('crypto');
const { createService, asyncHandler, requireAdmin, retry } = require('../../../shared/http');
const { createBus } = require('../../../shared/bus');
const { badRequest, notFound, conflict } = require('../../../shared/errors');
const { Category, Product, VALID_SIZES, slugify, resolveColorHex, buildSku } = require('./models');
const { SEED_CATEGORIES, SEED_PRODUCTS } = require('./seeds');
const { uploadImage, UPLOAD_DIR, hasCloudinaryConfig } = require('./uploader');

const { app, log, metrics, addHealthCheck, start } = createService('product-service', { jsonLimit: '2mb' });
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });
const bus = process.env.RABBIT_URL ? createBus({ url: process.env.RABBIT_URL, log, metrics }) : null;

addHealthCheck('mongodb', async () => {
  if (mongoose.connection.readyState !== 1) throw new Error('MongoDB disconnected');
  await mongoose.connection.db.admin().ping();
});

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeProductInput(body, existingCode = null) {
  const name = String(body.name || '').trim();
  const category = String(body.category || '').trim();
  const price = Number(body.price);
  if (!name) throw badRequest('Tên sản phẩm không được để trống');
  if (!category) throw badRequest('Danh mục sản phẩm là bắt buộc');
  if (!Number.isFinite(price) || price < 1000) throw badRequest('Giá bán phải từ 1.000đ trở lên');

  const rawCode = String(body.code || existingCode || `ATL-${randomUUID().slice(0, 5)}`).trim().toUpperCase();
  if (!/^[A-Z0-9-]{3,24}$/.test(rawCode)) throw badRequest('Mã sản phẩm chỉ gồm chữ, số và dấu gạch ngang (3–24 ký tự)');

  const rawImages = Array.isArray(body.images)
    ? body.images.map((u) => String(u || '').trim()).filter(Boolean)
    : [];
  if (body.image && !rawImages.includes(String(body.image).trim())) rawImages.unshift(String(body.image).trim());
  const image = rawImages[0] || 'https://images.unsplash.com/photo-1523381210434-271e8be1f52b?w=1000&q=80';
  const images = rawImages.length ? rawImages : [image];

  const inputVariants = Array.isArray(body.variants) ? body.variants : [];
  if (!inputVariants.length) throw badRequest('Sản phẩm phải có ít nhất 1 biến thể (size & màu sắc)');

  const seen = new Set();
  const variants = [];
  for (const raw of inputVariants) {
    const size = String(raw?.size || '').trim().toUpperCase();
    const color = String(raw?.color || '').trim();
    if (!VALID_SIZES.includes(size)) throw badRequest(`Size "${size}" không hợp lệ (chấp nhận: ${VALID_SIZES.join(', ')})`);
    if (!color) throw badRequest('Màu sắc của biến thể không được để trống');
    const key = `${size}|${color.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    variants.push({
      sku: buildSku(rawCode, size, color),
      size,
      color,
      colorHex: resolveColorHex(color, raw.colorHex),
    });
  }

  return {
    code: rawCode,
    name,
    slug: `${slugify(name)}-${rawCode.toLowerCase()}`,
    category,
    price: Math.round(price),
    description: String(body.description || '').trim(),
    material: String(body.material || 'Cotton cao cấp').trim(),
    image,
    images,
    variants,
    active: body.active === undefined ? true : Boolean(body.active),
  };
}

async function emitCatalogEvent(routingKey, payload) {
  if (!bus?.isConnected()) return;
  try {
    await bus.publish(routingKey, {
      eventId: randomUUID(),
      event: routingKey,
      occurredAt: new Date().toISOString(),
      ...payload,
    });
  } catch (error) {
    log.warn('failed to publish catalog event', { routingKey, error: error.message });
  }
}

async function seedCatalog() {
  await mongoose.connect(process.env.MONGO_URL);
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });

  for (const cat of SEED_CATEGORIES) {
    await Category.updateOne({ name: cat.name }, { $setOnInsert: cat }, { upsert: true });
  }

  // Nâng cấp các bản ghi sản phẩm cũ (nếu volume cũ đã tồn tại từ phiên bản trước)
  const legacyProducts = await Product.find({ $or: [{ code: { $exists: false } }, { code: null }, { code: '' }] });
  let seq = 1;
  for (const doc of legacyProducts) {
    const code = `ATL-LG${String(seq++).padStart(2, '0')}`;
    doc.code = code;
    doc.slug = `${slugify(doc.name)}-${code.toLowerCase()}`;
    doc.images = doc.images?.length ? doc.images : doc.image ? [doc.image] : [];
    doc.active = doc.active !== false;
    doc.variants = (doc.variants || []).map((v) => ({
      sku: v.sku || buildSku(code, v.size || 'M', v.color || 'Đen'),
      size: VALID_SIZES.includes(v.size) ? v.size : 'M',
      color: v.color || 'Đen',
      colorHex: resolveColorHex(v.color, v.colorHex),
    }));
    await doc.save();
  }

  for (const seed of SEED_PRODUCTS) {
    await Product.updateOne({ code: seed.code }, { $setOnInsert: seed }, { upsert: true });
  }

  log.info('catalog ready', { cloudinary: hasCloudinaryConfig() });
}

// --- Public Storefront Endpoints ---

app.get(
  '/categories',
  asyncHandler(async (_req, res) => {
    const [categories, counts] = await Promise.all([
      Category.find().sort({ name: 1 }).lean(),
      Product.aggregate([{ $match: { active: true } }, { $group: { _id: '$category', count: { $sum: 1 } } }]),
    ]);
    const countMap = new Map(counts.map((c) => [c._id, c.count]));
    res.json(
      categories.map((c) => ({
        _id: c._id,
        name: c.name,
        slug: c.slug,
        description: c.description || '',
        productCount: countMap.get(c.name) || 0,
      })),
    );
  }),
);

app.get(
  '/products/facets',
  asyncHandler(async (_req, res) => {
    const products = await Product.find({ active: true }).select('price variants').lean();
    const colorMap = new Map();
    const sizeSet = new Set();
    let minPrice = Infinity;
    let maxPrice = 0;

    for (const p of products) {
      if (p.price < minPrice) minPrice = p.price;
      if (p.price > maxPrice) maxPrice = p.price;
      for (const v of p.variants || []) {
        sizeSet.add(v.size);
        if (!colorMap.has(v.color)) colorMap.set(v.color, v.colorHex || resolveColorHex(v.color));
      }
    }

    const sizes = VALID_SIZES.filter((s) => sizeSet.has(s));
    const colors = [...colorMap.entries()]
      .map(([name, hex]) => ({ name, hex }))
      .sort((a, b) => a.name.localeCompare(b.name, 'vi'));

    res.json({
      sizes,
      colors,
      minPrice: Number.isFinite(minPrice) ? minPrice : 0,
      maxPrice,
    });
  }),
);

app.get(
  '/products',
  asyncHandler(async (req, res) => {
    const filter = { active: true };
    if (req.query.search) {
      const rx = new RegExp(escapeRegex(String(req.query.search).trim()), 'i');
      filter.$or = [{ name: rx }, { code: rx }, { description: rx }, { material: rx }];
    }
    if (req.query.category) filter.category = String(req.query.category);

    const variantMatch = {};
    if (req.query.size) variantMatch.size = String(req.query.size).toUpperCase();
    if (req.query.color) variantMatch.color = new RegExp(`^${escapeRegex(String(req.query.color).trim())}$`, 'i');
    if (Object.keys(variantMatch).length) filter.variants = { $elemMatch: variantMatch };

    if (req.query.minPrice || req.query.maxPrice) {
      filter.price = {};
      if (req.query.minPrice) filter.price.$gte = Number(req.query.minPrice);
      if (req.query.maxPrice) filter.price.$lte = Number(req.query.maxPrice);
    }

    const sortMap = {
      newest: { createdAt: -1 },
      price_asc: { price: 1 },
      price_desc: { price: -1 },
      name: { name: 1 },
    };
    const sort = sortMap[req.query.sort] || sortMap.newest;
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 12));

    const [items, total] = await Promise.all([
      Product.find(filter)
        .sort(sort)
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Product.countDocuments(filter),
    ]);

    res.json({
      items,
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
    });
  }),
);

app.get(
  '/products/:id',
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const query = mongoose.isValidObjectId(id)
      ? { $or: [{ _id: id }, { slug: id }, { code: id.toUpperCase() }] }
      : { $or: [{ slug: id }, { code: id.toUpperCase() }] };
    const product = await Product.findOne(query).lean();
    if (!product) throw notFound('Không tìm thấy sản phẩm');
    res.json(product);
  }),
);

app.get('/media/:file', (req, res, next) => {
  const safeName = path.basename(String(req.params.file || ''));
  const fullPath = path.join(UPLOAD_DIR, safeName);
  if (!safeName || !fs.existsSync(fullPath)) return next(notFound('Không tìm thấy file ảnh'));
  res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
  return res.sendFile(fullPath);
});

// Endpoint nội bộ cho Inventory/Order đồng bộ catalog đầy đủ
app.get(
  '/internal/products',
  asyncHandler(async (_req, res) => {
    const items = await Product.find({ active: true }).lean();
    res.json(items);
  }),
);

// --- Admin Catalog & Upload Endpoints ---

app.get(
  '/admin/products',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const filter = {};
    if (req.query.search) {
      const rx = new RegExp(escapeRegex(String(req.query.search).trim()), 'i');
      filter.$or = [{ name: rx }, { code: rx }];
    }
    if (req.query.category) filter.category = String(req.query.category);
    const items = await Product.find(filter).sort({ createdAt: -1 }).lean();
    res.json(items);
  }),
);

app.post(
  '/admin/products',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const payload = normalizeProductInput(req.body);
    const catExists = await Category.exists({ name: payload.category });
    if (!catExists) {
      await Category.create({
        name: payload.category,
        slug: slugify(payload.category),
        description: `Danh mục ${payload.category}`,
      });
    }
    let created;
    try {
      created = await Product.create(payload);
    } catch (error) {
      if (error.code === 11000) throw conflict('Mã sản phẩm (code) đã tồn tại', 'DUPLICATE_CODE');
      throw error;
    }
    await emitCatalogEvent('catalog.product.upserted', {
      productId: String(created._id),
      code: created.code,
      name: created.name,
      variants: created.variants,
    });
    res.status(201).json(created);
  }),
);

app.put(
  '/admin/products/:id',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const existing = await Product.findById(req.params.id);
    if (!existing) throw notFound('Không tìm thấy sản phẩm');
    const payload = normalizeProductInput(req.body, existing.code);
    Object.assign(existing, payload);
    try {
      await existing.save();
    } catch (error) {
      if (error.code === 11000) throw conflict('Mã sản phẩm (code) đã tồn tại', 'DUPLICATE_CODE');
      throw error;
    }
    await emitCatalogEvent('catalog.product.upserted', {
      productId: String(existing._id),
      code: existing.code,
      name: existing.name,
      variants: existing.variants,
    });
    res.json(existing);
  }),
);

app.delete(
  '/admin/products/:id',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const deleted = await Product.findByIdAndDelete(req.params.id);
    if (!deleted) throw notFound('Không tìm thấy sản phẩm');
    await emitCatalogEvent('catalog.product.deleted', { productId: String(deleted._id) });
    res.json({ deleted: true });
  }),
);

app.post(
  '/admin/categories',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const name = String(req.body.name || '').trim();
    const description = String(req.body.description || '').trim();
    if (!name) throw badRequest('Tên danh mục không được để trống');
    try {
      const created = await Category.create({ name, slug: slugify(name), description });
      res.status(201).json({ ...created.toObject(), productCount: 0 });
    } catch (error) {
      if (error.code === 11000) throw conflict('Danh mục này đã tồn tại', 'CATEGORY_EXISTS');
      throw error;
    }
  }),
);

app.put(
  '/admin/categories/:id',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const name = String(req.body.name || '').trim();
    const description = String(req.body.description || '').trim();
    if (!name) throw badRequest('Tên danh mục không được để trống');

    const category = await Category.findById(req.params.id);
    if (!category) throw notFound('Không tìm thấy danh mục');
    const oldName = category.name;
    category.name = name;
    category.slug = slugify(name);
    category.description = description;
    try {
      await category.save();
    } catch (error) {
      if (error.code === 11000) throw conflict('Tên danh mục bị trùng', 'CATEGORY_EXISTS');
      throw error;
    }
    if (oldName !== name) {
      await Product.updateMany({ category: oldName }, { $set: { category: name } });
    }
    const productCount = await Product.countDocuments({ category: name, active: true });
    res.json({ ...category.toObject(), productCount });
  }),
);

app.delete(
  '/admin/categories/:id',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const category = await Category.findById(req.params.id);
    if (!category) throw notFound('Không tìm thấy danh mục');
    const inUse = await Product.exists({ category: category.name });
    if (inUse) throw conflict('Không thể xóa danh mục đang chứa sản phẩm', 'CATEGORY_IN_USE');
    await category.deleteOne();
    res.json({ deleted: true });
  }),
);

app.post(
  '/admin/uploads',
  requireAdmin,
  (req, res, next) => {
    upload.single('file')(req, res, (err) => {
      if (err?.code === 'LIMIT_FILE_SIZE') return next(badRequest('Ảnh tối đa 5MB', 'FILE_TOO_LARGE'));
      if (err) return next(badRequest(err.message));
      return next();
    });
  },
  asyncHandler(async (req, res) => {
    const result = await uploadImage(req.file, log);
    res.status(201).json(result);
  }),
);

start(Number(process.env.PORT || 8002), async () => {
  await retry('product_db', seedCatalog, { log });
  if (bus) bus.connect().catch((err) => log.warn('rabbit connect deferred', { error: err.message }));
});
