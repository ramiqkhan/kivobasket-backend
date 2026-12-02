const { Payment, Order } = require('../models');
const orderService = require('./order.service');
const ApiError = require('../utils/ApiError');
const { ORDER_STATUS, PAYMENT_STATUS } = require('../utils/constants');

/**
 * PATCH /admin/payments/:id { status, note } — returns the full order.
 *  - verified  : TID matched the statement -> order payment_pending -> confirmed
 *  - rejected  : TID not found (note required) -> order cancelled, stock returned
 *  - collected : cash received for a COD order
 */
async function updateStatus(id, { status, note = '' }, admin) {
  const payment = await Payment.findById(id);
  if (!payment) throw ApiError.notFound('Payment not found.');
  const order = await Order.findById(payment.order);
  if (!order) throw ApiError.notFound('Order for this payment not found.');

  if (status === PAYMENT_STATUS.COLLECTED && payment.method !== 'cod') {
    throw ApiError.badRequest('Only cash payments are collected.');
  }
  if ([PAYMENT_STATUS.VERIFIED, PAYMENT_STATUS.REJECTED].includes(status) && payment.method === 'cod') {
    throw ApiError.badRequest('Cash payments are marked collected, not verified.');
  }
  if (payment.status !== PAYMENT_STATUS.PENDING) throw ApiError.conflict(`This payment is already ${payment.status}.`);
  if (status === PAYMENT_STATUS.REJECTED && !note.trim()) throw ApiError.badRequest('Say why the payment was rejected.');

  const updated = await Payment.findOneAndUpdate(
    { _id: payment._id, status: PAYMENT_STATUS.PENDING },
    { $set: { status, note: note.trim(), verifiedBy: admin._id, verifiedAt: new Date() } },
    { returnDocument: 'after' }
  );
  if (!updated) throw ApiError.conflict('This payment was just updated by someone else. Refresh and try again.');

  if (status === PAYMENT_STATUS.VERIFIED && order.status === ORDER_STATUS.PAYMENT_PENDING) {
    await orderService.applyStatus(order, ORDER_STATUS.CONFIRMED, `Payment verified (TID ${payment.transactionRef})`, admin);
  }
  if (status === PAYMENT_STATUS.REJECTED && ![ORDER_STATUS.CANCELLED, ORDER_STATUS.DELIVERED].includes(order.status)) {
    await orderService.applyStatus(order, ORDER_STATUS.CANCELLED, `Payment rejected: ${note.trim()}`, admin);
  }

  return orderService.get(order._id);
}

module.exports = { updateStatus };
