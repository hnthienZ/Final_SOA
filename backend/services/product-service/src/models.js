'use strict';

const mongoose = require('mongoose');

const VALID_SIZES = ['S', 'M', 'L', 'XL', 'OS'];

const COLOR_PALETTE = {
  đen: '#1c1c1e',
  trắng: '#f5f4f0',
  be: '#cbb799',
  kem: '#ebe4d5',
  xanh: '#365865',
  'xanh navy': '#1e2d44',
  đỏ: '#8e2932',
  nâu: '#6b4c3b',
  xám: '#7c7f84',
  hồng: '#d8a7ad',
  rêu: '#4f5d4e',
};

function slugify(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function skuPart(text) {
  return slugify(text).replace(/-/g, '').toUpperCase().slice(0, 8) || 'STD';
}

function resolveColorHex(color, explicitHex) {
  if (explicitHex && /^#[0-9a-f]{3,8}$/i.test(explicitHex)) return explicitHex;
  const key = String(color || '').trim().toLowerCase();
  return COLOR_PALETTE[key] || '#6b7280';
}

function buildSku(code, size, color) {
  return `${String(code).toUpperCase()}-${String(size).toUpperCase()}-${skuPart(color)}`;
}

const categorySchema = new mongoose.Schema(
  {
    name: { type: String, unique: true, required: true, trim: true },
    slug: { type: String, unique: true, required: true },
    description: { type: String, default: '' },
  },
  { timestamps: { createdAt: 'createdAt', updatedAt: 'updatedAt' } },
);

const variantSchema = new mongoose.Schema(
  {
    sku: { type: String, required: true },
    size: { type: String, enum: VALID_SIZES, required: true },
    color: { type: String, required: true, trim: true },
    colorHex: { type: String, default: '#1c1c1e' },
  },
  { _id: false },
);

const productSchema = new mongoose.Schema(
  {
    code: { type: String, unique: true, required: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, index: true },
    category: { type: String, required: true, index: true },
    price: { type: Number, min: 1000, required: true, index: true },
    description: { type: String, default: '' },
    material: { type: String, default: 'Cotton cao cấp' },
    image: { type: String, default: '' },
    images: { type: [String], default: [] },
    variants: { type: [variantSchema], default: [] },
    active: { type: Boolean, default: true, index: true },
  },
  { timestamps: { createdAt: 'createdAt', updatedAt: 'updatedAt' } },
);

const Category = mongoose.model('Category', categorySchema);
const Product = mongoose.model('Product', productSchema);

module.exports = {
  Category,
  Product,
  VALID_SIZES,
  slugify,
  resolveColorHex,
  buildSku,
};
