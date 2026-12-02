const multer = require('multer');
const ApiError = require('../utils/ApiError');

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif'];

/** Images are kept in memory and streamed straight to Cloudinary. */
const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (IMAGE_TYPES.includes(file.mimetype)) return cb(null, true);
    return cb(ApiError.badRequest('Only JPG, PNG, WEBP, AVIF or GIF images are allowed.', 'INVALID_FILE_TYPE'));
  },
});

module.exports = { imageUpload };
