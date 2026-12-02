const { Schema, model } = require('mongoose');
const { toJSONPlugin } = require('./plugins');

const categorySchema = new Schema(
  {
    _id: { type: String, trim: true, lowercase: true }, // slug, e.g. "oils"
    name: { type: String, required: true, trim: true },
    nameUrdu: { type: String, trim: true, default: '' },
    tagline: { type: String, trim: true, default: '' }, // e.g. "Meezan, Eva, Dalda"
    image: { type: String, default: '' },
    imagePublicId: { type: String, default: null }, // Cloudinary id, for deletion
    sortOrder: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

categorySchema.index({ isActive: 1, sortOrder: 1 });
categorySchema.plugin(toJSONPlugin);

module.exports = model('Category', categorySchema);
