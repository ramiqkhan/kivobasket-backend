const { cloudinary, isCloudinaryConfigured } = require('../config/cloudinary');
const env = require('../config/env');
const ApiError = require('../utils/ApiError');

const FOLDERS = ['products', 'categories', 'bundles', 'misc'];

function assertConfigured() {
  if (!isCloudinaryConfigured) {
    throw new ApiError(503, 'Image uploads are not set up yet (add the CLOUDINARY_* keys to the backend .env).', 'UPLOADS_DISABLED');
  }
}

/** Streams an in-memory file (from multer) to Cloudinary. */
function uploadBuffer(buffer, { folder = 'misc' } = {}) {
  assertConfigured();
  const sub = FOLDERS.includes(folder) ? folder : 'misc';
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: `${env.cloudinary.folder}/${sub}`,
        resource_type: 'image',
        transformation: [{ width: 1600, height: 1600, crop: 'limit' }],
      },
      (err, result) => {
        if (err) return reject(new ApiError(502, `Image upload failed: ${err.message}`, 'UPLOAD_FAILED'));
        return resolve({ url: result.secure_url, public_id: result.public_id, width: result.width, height: result.height });
      }
    );
    stream.end(buffer);
  });
}

/**
 * Recovers the Cloudinary public id from one of OUR delivery URLs, e.g.
 * https://res.cloudinary.com/<cloud>/image/upload/v1712/kivobasket/products/abc.jpg -> kivobasket/products/abc
 * Returns null for any other URL (Unsplash seed images etc.), so those are never deleted.
 */
function publicIdFromUrl(url) {
  if (!url || !env.cloudinary.cloudName) return null;
  const prefix = `res.cloudinary.com/${env.cloudinary.cloudName}/image/upload/`;
  const i = String(url).indexOf(prefix);
  if (i === -1) return null;
  const rest = url.slice(i + prefix.length).replace(/^(?:[^/]+\/)*?v\d+\//, '');
  const id = rest.replace(/\.[a-z0-9]+$/i, '');
  return id.startsWith(`${env.cloudinary.folder}/`) ? id : null;
}

/** Best effort: a failed delete must never break the request that replaced the image. */
async function deleteImage(publicId) {
  if (!publicId || !isCloudinaryConfigured) return false;
  try {
    const res = await cloudinary.uploader.destroy(publicId, { resource_type: 'image' });
    return res.result === 'ok';
  } catch (err) {
    console.warn('[cloudinary] delete failed', publicId, err.message);
    return false;
  }
}

/** Deletes Cloudinary images that were in `beforeUrls` but are not in `afterUrls`. */
async function deleteRemoved(beforeUrls, afterUrls) {
  const keep = new Set(afterUrls.filter(Boolean));
  const gone = [...new Set(beforeUrls.filter((u) => u && !keep.has(u)))];
  await Promise.all(gone.map((u) => deleteImage(publicIdFromUrl(u))));
}

module.exports = { uploadBuffer, publicIdFromUrl, deleteImage, deleteRemoved, FOLDERS };
