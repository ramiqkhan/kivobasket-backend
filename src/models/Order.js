const { Schema, model } = require('mongoose');
const { toJSONPlugin, wholeRupees } = require('./plugins');
const { ORDER_STATUS, DELIVERY_SLOTS, PAYMENT_METHODS } = require('../utils/constants');

/** Snapshot of a cart line at order time — later catalog edits never change it. */
const orderItemSchema = new Schema(
  {
    kind: { type: String, enum: ['variant', 'bundle'], required: true },
    variant: { type: Schema.Types.ObjectId, ref: 'Variant', default: null },
    bundle: { type: String, ref: 'Bundle', default: null },
    product: { type: String, ref: 'Product', default: null },
    name: { type: String, required: true },
    variantLabel: { type: String, default: '' },
    sku: { type: String, default: '' },
    image: { type: String, default: '' },
    unitPrice: { type: Number, required: true, validate: wholeRupees },
    qty: { type: Number, required: true, min: 1 },
    lineTotal: { type: Number, required: true, validate: wholeRupees },
  },
  { _id: true }
);

/** order_status_events — embedded history behind the tracking page and admin timeline. */
const statusEventSchema = new Schema(
  {
    status: { type: String, enum: Object.values(ORDER_STATUS), required: true },
    note: { type: String, default: '' },
    changedBy: { type: Schema.Types.ObjectId, ref: 'AdminUser', default: null },
    changedByName: { type: String, default: 'system' },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const orderSchema = new Schema(
  {
    orderNumber: { type: String, required: true, unique: true }, // KVO-100001

    // Copied at order time
    customerName: { type: String, required: true },
    phone: { type: String, required: true },
    address: {
      area: { type: Schema.Types.ObjectId, ref: 'DeliveryArea', required: true },
      areaName: { type: String, required: true },
      city: { type: String, required: true },
      addressLine: { type: String, required: true },
      landmark: { type: String, default: '' },
      fullAddress: { type: String, required: true },
    },

    deliverySlot: { type: String, enum: DELIVERY_SLOTS, required: true },
    riderInstruction: { type: String, required: true },
    deliveryNote: { type: String, default: '' },

    items: { type: [orderItemSchema], validate: (v) => v.length > 0 },

    subtotal: { type: Number, required: true, validate: wholeRupees },
    discount: { type: Number, default: 0, validate: wholeRupees },
    deliveryFee: { type: Number, default: 0, validate: wholeRupees },
    total: { type: Number, required: true, validate: wholeRupees },
    promoCode: { type: String, default: null },

    paymentMethod: { type: String, enum: PAYMENT_METHODS, required: true },
    payment: { type: Schema.Types.ObjectId, ref: 'Payment', default: null },

    status: { type: String, enum: Object.values(ORDER_STATUS), default: ORDER_STATUS.PLACED },
    statusHistory: { type: [statusEventSchema], default: [] },
    cancelReason: { type: String, default: '' },

    // Exactly what was taken out of stock (bundles expanded), so a cancel puts back the same amounts.
    stockReserved: {
      type: [new Schema({ variant: { type: Schema.Types.ObjectId, ref: 'Variant' }, qty: Number }, { _id: false })],
      default: [],
    },
    stockRestored: { type: Boolean, default: false },
    // Sent by the storefront so a double-click or network retry can't create the order twice
    idempotencyKey: { type: String, default: undefined },
  },
  { timestamps: true }
);

orderSchema.index({ createdAt: -1 });
orderSchema.index({ status: 1, createdAt: -1 });
orderSchema.index({ phone: 1, createdAt: -1 });
orderSchema.index({ 'address.area': 1 });
orderSchema.index({ idempotencyKey: 1 }, { unique: true, sparse: true });
orderSchema.plugin(toJSONPlugin);

module.exports = model('Order', orderSchema);
