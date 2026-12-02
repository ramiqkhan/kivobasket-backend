const { Schema, model } = require('mongoose');
const { toJSONPlugin, wholeRupees } = require('./plugins');

const deliveryAreaSchema = new Schema(
  {
    city: { type: Schema.Types.ObjectId, ref: 'City', required: true },
    name: { type: String, required: true, trim: true },
    isActive: { type: Boolean, default: true },
    // null => use the global delivery_fee setting
    deliveryFeeOverride: { type: Number, default: null, min: 0, validate: wholeRupees },
    sortOrder: { type: Number, default: 0 },
  },
  { timestamps: true }
);

deliveryAreaSchema.index({ city: 1, name: 1 }, { unique: true });
deliveryAreaSchema.index({ isActive: 1, sortOrder: 1 });
deliveryAreaSchema.plugin(toJSONPlugin);

module.exports = model('DeliveryArea', deliveryAreaSchema);
