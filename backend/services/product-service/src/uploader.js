'use strict';

const fs = require('fs/promises');
const path = require('path');
const { createHash, randomUUID } = require('crypto');
const { badRequest } = require('../../../shared/errors');

const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(process.cwd(), 'uploads');
const MIME_EXT = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

function hasCloudinaryConfig() {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET,
  );
}

/**
 * Upload ảnh lên Cloudinary qua REST API chính thức (ký SHA-1).
 * Khi chưa cấu hình Cloudinary trong `.env`, tự động lưu vào volume cục bộ `/api/media/:file`
 * để demo offline/local vẫn upload được file thật từ máy tính.
 */
async function uploadImage(file, log) {
  if (!file || !file.buffer) throw badRequest('Vui lòng đính kèm file ảnh (field "file")');
  const ext = MIME_EXT[file.mimetype];
  if (!ext) throw badRequest('Chỉ hỗ trợ ảnh JPG, PNG, WEBP hoặc GIF', 'UNSUPPORTED_IMAGE');

  if (hasCloudinaryConfig()) {
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME.trim();
    const apiKey = process.env.CLOUDINARY_API_KEY.trim();
    const apiSecret = process.env.CLOUDINARY_API_SECRET.trim();
    const folder = 'atelier-products';
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = createHash('sha1')
      .update(`folder=${folder}&timestamp=${timestamp}${apiSecret}`)
      .digest('hex');

    const form = new FormData();
    form.append('file', new Blob([file.buffer], { type: file.mimetype }), `upload.${ext}`);
    form.append('api_key', apiKey);
    form.append('timestamp', String(timestamp));
    form.append('folder', folder);
    form.append('signature', signature);

    const response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(15000),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok || !body.secure_url) {
      log.warn('cloudinary upload failed, falling back to local storage', { error: body.error?.message });
    } else {
      return { url: body.secure_url, provider: 'cloudinary', publicId: body.public_id };
    }
  }

  await fs.mkdir(UPLOAD_DIR, { recursive: true });
  const filename = `${Date.now()}-${randomUUID().slice(0, 8)}.${ext}`;
  await fs.writeFile(path.join(UPLOAD_DIR, filename), file.buffer);
  return { url: `/api/media/${filename}`, provider: 'local', publicId: filename };
}

module.exports = { uploadImage, UPLOAD_DIR, hasCloudinaryConfig };
