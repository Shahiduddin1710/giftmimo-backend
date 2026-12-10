import crypto from 'node:crypto';
import sharp from 'sharp';
import { cloudinary } from '../config/cloudinary.js';
import { AppError } from '../utils/errors.js';

const VALID_SHARP_FORMATS = new Set(['jpeg', 'png', 'webp', 'heif', 'avif']);

async function processImageBuffer(buffer, { maxDimension = 1600, square = false } = {}) {
  if (!buffer || buffer.length === 0) {
    throw new AppError('Image file is empty', 400, 'EMPTY_IMAGE');
  }

  let metadata;
  try {
    metadata = await sharp(buffer).metadata();
  } catch {
    throw new AppError('Uploaded file is not a valid image', 400, 'INVALID_IMAGE_CONTENT');
  }

  if (!metadata.format || !VALID_SHARP_FORMATS.has(metadata.format)) {
    throw new AppError('Unsupported image format', 400, 'INVALID_IMAGE_CONTENT');
  }

  let pipeline = sharp(buffer).rotate(); // Auto-orient based on EXIF and strip EXIF on output

  if (square) {
    pipeline = pipeline.resize(maxDimension, maxDimension, {
      fit: 'cover',
      position: 'attention',
      withoutEnlargement: true,
    });
  } else {
    pipeline = pipeline.resize(maxDimension, maxDimension, {
      fit: 'inside',
      withoutEnlargement: true,
    });
  }

  const { data, info } = await pipeline
    .webp({ quality: 84 })
    .toBuffer({ resolveWithObject: true });

  return {
    buffer: data,
    width: info.width,
    height: info.height,
    bytes: info.size,
    format: 'webp',
  };
}

function uploadBufferToCloudinary(buffer, options) {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(options, (err, result) => {
      if (err) {
        reject(new AppError('Image upload failed. Please try again.', 502, 'IMAGE_UPLOAD_FAILED'));
        return;
      }
      resolve(result);
    });
    stream.end(buffer);
  });
}

export async function uploadGiftImage(buffer, userId) {
  const processed = await processImageBuffer(buffer, { maxDimension: 1600, square: false });
  const publicId = `giftmimo/users/${userId}/gifts/${crypto.randomUUID()}`;

  const result = await uploadBufferToCloudinary(processed.buffer, {
    public_id: publicId,
    resource_type: 'image',
    type: 'authenticated',
    format: 'webp',
    overwrite: false,
  });

  return {
    publicId: result.public_id,
    version: result.version,
    format: result.format || processed.format,
    width: result.width || processed.width,
    height: result.height || processed.height,
    bytes: result.bytes || processed.bytes,
  };
}

export async function uploadAvatarImage(buffer, userId) {
  const processed = await processImageBuffer(buffer, { maxDimension: 600, square: true });
  const publicId = `giftmimo/users/${userId}/avatars/${crypto.randomUUID()}`;

  const result = await uploadBufferToCloudinary(processed.buffer, {
    public_id: publicId,
    resource_type: 'image',
    type: 'authenticated',
    format: 'webp',
    overwrite: false,
  });

  return {
    publicId: result.public_id,
    version: result.version,
  };
}

export function getSignedGiftImageUrls(publicId, version) {
  if (!publicId) {
    return { imageUrl: null, thumbnailUrl: null };
  }

  const baseOptions = {
    type: 'authenticated',
    resource_type: 'image',
    sign_url: true,
    secure: true,
    ...(version ? { version } : {}),
  };

  const imageUrl = cloudinary.url(publicId, {
    ...baseOptions,
    transformation: [{ width: 1400, crop: 'limit', quality: 'auto:good', fetch_format: 'auto' }],
  });

  const thumbnailUrl = cloudinary.url(publicId, {
    ...baseOptions,
    transformation: [
      { width: 480, height: 480, crop: 'fill', gravity: 'auto', quality: 'auto:good', fetch_format: 'auto' },
    ],
  });

  return { imageUrl, thumbnailUrl };
}

export function getSignedAvatarUrl(publicId, version) {
  if (!publicId) return null;

  return cloudinary.url(publicId, {
    type: 'authenticated',
    resource_type: 'image',
    sign_url: true,
    secure: true,
    ...(version ? { version } : {}),
    transformation: [
      { width: 320, height: 320, crop: 'fill', gravity: 'face', quality: 'auto:good', fetch_format: 'auto' },
    ],
  });
}

export async function deleteAuthenticatedImage(publicId) {
  if (!publicId) return;
  try {
    await cloudinary.uploader.destroy(publicId, {
      resource_type: 'image',
      type: 'authenticated',
      invalidate: true,
    });
  } catch (err) {
    console.warn('[Cloudinary] Failed to delete asset:', publicId, err?.message);
  }
}
