const { Schema, model } = require('mongoose');
const { toJSONPlugin } = require('./plugins');

/** Audit log of every stock change (manual adjustments and orders). */
const stockMovementSchema = new Schema(
  {
    variant: { type: Schema.Types.ObjectId, ref: 'Variant', required: true },
    sku: { type: String, required: true },
    change: { type: Number, required: true }, // +10 restock, -2 sold (dashboard: delta)
    before: { type: Number, default: null },
    after: { type: Number, default: null },
    reason: { type: String, required: true, trim: true, maxlength: 200 }, // free text, e.g. "Restock from supplier"
    note: { type: String, default: '' },
    order: { type: Schema.Types.ObjectId, ref: 'Order', default: null },
    by: { type: Schema.Types.ObjectId, ref: 'AdminUser', default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

stockMovementSchema.index({ variant: 1, createdAt: -1 });
stockMovementSchema.plugin(toJSONPlugin);

module.exports = model('StockMovement', stockMovementSchema);
