const { Schema, model } = require('mongoose');
const { toJSONPlugin, wholeRupees } = require('./plugins');

const bundleItemSchema = new Schema(
  {
    variant: { type: Schema.Types.ObjectId, ref: 'Variant', default: null }, // linked => stock deducted
    qty: { type: Number, default: 1, min: 1 },
    displayText: { type: String, required: true, trim: true }, // "Meezan Canola Cooking Oil — 3 Ltr Bottle"
  },
  { _id: false }
);

const bundleSchema = new Schema(
  {
    _id: { type: String, trim: true, lowercase: true }, // slug, e.g. "bundle-family-box"
    name: { type: String, required: true, trim: true },
    subtitle: { type: String, default: '' },
    price: { type: Number, required: true, min: 0, validate: wholeRupees },
    oldPrice: { type: Number, default: null, min: 0, validate: wholeRupees },
    tag: { type: String, default: '' },
    image: { type: String, default: '' },
    imagePublicId: { type: String, default: null },
    items: { type: [bundleItemSchema], default: [] },
    sortOrder: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

// savings = oldPrice − price (computed, never stored)
bundleSchema.virtual('savings').get(function savings() {
  return this.oldPrice ? Math.max(0, this.oldPrice - this.price) : 0;
});

bundleSchema.index({ isActive: 1, sortOrder: 1 });
bundleSchema.plugin(toJSONPlugin);

module.exports = model('Bundle', bundleSchema);
