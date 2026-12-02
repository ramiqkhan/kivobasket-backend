const { Schema, model } = require('mongoose');
const { toJSONPlugin, wholeRupees } = require('./plugins');

/**
 * A sellable pack size of a product. The cart line is a variant.
 * Labels like "5ltr" repeat across products, so the real key is _id and `sku` is unique.
 */
const variantSchema = new Schema(
  {
    product: { type: String, ref: 'Product', required: true, index: true },
    code: { type: String, trim: true, default: '' }, // legacy frontend id, e.g. "5ltr"
    label: { type: String, required: true, trim: true }, // "5 Ltr Jerry Can"
    sku: { type: String, required: true, unique: true, trim: true, uppercase: true },
    price: { type: Number, required: true, min: 0, validate: wholeRupees },
    oldPrice: { type: Number, default: null, min: 0, validate: wholeRupees },
    stockQty: { type: Number, default: 0, min: 0, validate: { validator: Number.isInteger } },
    sortOrder: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

variantSchema.index({ product: 1, sortOrder: 1 });
variantSchema.plugin(toJSONPlugin);

module.exports = model('Variant', variantSchema);
