const { Schema, model } = require('mongoose');
const { toJSONPlugin, wholeRupees } = require('./plugins');
const { PAYMENT_METHODS, PAYMENT_STATUS } = require('../utils/constants');

const paymentSchema = new Schema(
  {
    order: { type: Schema.Types.ObjectId, ref: 'Order', required: true, unique: true },
    method: { type: String, enum: PAYMENT_METHODS, required: true },
    walletNumber: { type: String, default: null }, // JazzCash / EasyPaisa number
    walletProvider: { type: String, default: null }, // 'JazzCash' or 'EasyPaisa'
    transactionRef: { type: String, default: null, trim: true }, // TID or IBFT reference
    amount: { type: Number, required: true, validate: wholeRupees },
    status: { type: String, enum: Object.values(PAYMENT_STATUS), default: PAYMENT_STATUS.PENDING },
    note: { type: String, default: '' },
    verifiedBy: { type: Schema.Types.ObjectId, ref: 'AdminUser', default: null },
    verifiedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

paymentSchema.index({ status: 1, method: 1, createdAt: -1 });
paymentSchema.index({ transactionRef: 1 });
paymentSchema.plugin(toJSONPlugin);

module.exports = model('Payment', paymentSchema);
