const { Schema, model } = require('mongoose');
const { toJSONPlugin } = require('./plugins');

const imageSchema = new Schema(
  {
    url: { type: String, required: true },
    publicId: { type: String, default: null },
  },
  { _id: false }
);

const productSchema = new Schema(
  {
    _id: { type: String, trim: true, lowercase: true }, // slug, e.g. "meezan-canola-oil"
    name: { type: String, required: true, trim: true },
    brand: { type: String, required: true, trim: true },
    category: { type: String, ref: 'Category', required: true },
    description: { type: String, default: '' },
    origin: { type: String, default: '' },
    shelfLife: { type: String, default: '' },
    badge: { type: String, default: '' },
    image: { type: String, default: '' },
    imagePublicId: { type: String, default: null },
    gallery: { type: [imageSchema], default: [] },
    defaultVariantIndex: { type: Number, default: 0, min: 0 },
    sortOrder: { type: Number, default: 0 }, // "featured" sort
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

productSchema.virtual('variants', {
  ref: 'Variant',
  localField: '_id',
  foreignField: 'product',
  options: { sort: { sortOrder: 1, price: 1 } },
});

productSchema.index({ category: 1, isActive: 1, sortOrder: 1 });
productSchema.index({ brand: 1 });
productSchema.index({ name: 'text', brand: 'text', description: 'text' });
productSchema.plugin(toJSONPlugin);

module.exports = model('Product', productSchema);
