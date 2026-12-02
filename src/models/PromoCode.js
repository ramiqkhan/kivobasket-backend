const { Schema, model } = require('mongoose');
const { toJSONPlugin, wholeRupees } = require('./plugins');
const { PROMO_TYPES } = require('../utils/constants');

const promoCodeSchema = new Schema(
  {
    code: { type: String, required: true, unique: true, trim: true, uppercase: true },
    description: { type: String, default: '' },
    type: { type: String, enum: PROMO_TYPES, required: true },
    value: { type: Number, required: true, min: 0 }, // percent (0-100) or flat rupees
    minSubtotal: { type: Number, default: 0, validate: wholeRupees },
    maxDiscount: { type: Number, default: null, validate: wholeRupees },
    startsAt: { type: Date, default: null },
    endsAt: { type: Date, default: null },
    usageLimit: { type: Number, default: null }, // total uses
    perCustomerLimit: { type: Number, default: null },
    usedCount: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

promoCodeSchema.plugin(toJSONPlugin);

module.exports = model('PromoCode', promoCodeSchema);
