const ORDER_STATUS = Object.freeze({
  PLACED: 'placed',
  PAYMENT_PENDING: 'payment_pending',
  CONFIRMED: 'confirmed',
  PACKING: 'packing',
  OUT_FOR_DELIVERY: 'out_for_delivery',
  DELIVERED: 'delivered',
  CANCELLED: 'cancelled',
});

/** Allowed next statuses for each status (see spec: Order lifecycle). */
const ORDER_TRANSITIONS = Object.freeze({
  placed: ['payment_pending', 'confirmed', 'cancelled'],
  payment_pending: ['confirmed', 'cancelled'],
  confirmed: ['packing', 'cancelled'],
  packing: ['out_for_delivery', 'cancelled'],
  out_for_delivery: ['delivered'],
  delivered: [],
  cancelled: [],
});

const PAYMENT_METHODS = ['cod', 'wallet', 'raast'];
const PAYMENT_STATUS = Object.freeze({
  PENDING: 'pending',
  VERIFIED: 'verified',
  REJECTED: 'rejected',
  COLLECTED: 'collected',
});

const DELIVERY_SLOTS = ['express', 'evening'];

const RIDER_INSTRUCTIONS = ['Call on arrival', 'Ring doorbell', 'Leave with guard / gate', 'Do not ring bell (WhatsApp only)'];

const CONTACT_TOPICS = [
  'Order & Delivery Support',
  'Missing / Damaged Item Replacement',
  'Bulk / Wholesale Rashan Inquiry',
  'Payment / JazzCash / EasyPaisa Issue',
  'Brand / Distributor Partnership',
];

const PROMO_TYPES = ['percent', 'flat'];

module.exports = {
  ORDER_STATUS,
  ORDER_TRANSITIONS,
  PAYMENT_METHODS,
  PAYMENT_STATUS,
  DELIVERY_SLOTS,
  RIDER_INSTRUCTIONS,
  CONTACT_TOPICS,
  PROMO_TYPES,
};
