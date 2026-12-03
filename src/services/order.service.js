const mongoose = require('mongoose');
const { Order, Payment } = require('../models');
const promoService = require('./promo.service');
const stockService = require('./stock.service');
const ApiError = require('../utils/ApiError');
const { escapeRegex } = require('../utils/pagination');
const { ORDER_STATUS, ORDER_TRANSITIONS, PAYMENT_STATUS } = require('../utils/constants');
const S = require('../serializers');

const PAGE_SIZE = 25;
const ACTIVE = [ORDER_STATUS.CONFIRMED, ORDER_STATUS.PACKING, ORDER_STATUS.OUT_FOR_DELIVERY];

function event(status, note = '', admin = null) {
  return {
    status,
    note,
    changedBy: admin?._id ?? null,
    changedByName: admin?.name ?? 'system',
    createdAt: new Date(),
  };
}

const withPayment = (query) => query.populate({ path: 'payment', populate: { path: 'verifiedBy', select: 'name' } });

/* ───────────────────────── List ───────────────────────── */

/** GET /admin/orders?status=&area=&payment=&slot=&q=&page= */
async function list(query) {
  const page = Math.max(1, Number(query.page) || 1);
  const filter = {};

  if (query.area) filter['address.area'] = query.area;
  if (query.payment) filter.paymentMethod = query.payment;
  if (query.slot) filter.deliverySlot = query.slot;
  if (query.q) {
    const q = query.q.trim();
    const rx = new RegExp(escapeRegex(q), 'i');
    const or = [{ orderNumber: rx }, { customerName: rx }];
    const digits = q.replace(/\D/g, '');
    if (digits.length >= 4) {
      // Stored as 03XXXXXXXXX; accept 92300…, 0300…, 300…
      const local = digits.startsWith('92') ? `0${digits.slice(2)}` : digits;
      or.push({ phone: new RegExp(escapeRegex(local)) });
    }
    filter.$or = or;
  }

  // Tab counts use every filter except status
  const [countRows, latest] = await Promise.all([
    Order.aggregate([{ $match: filter }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
    Order.findOne().sort({ _id: -1 }).select('_id').lean(),
  ]);
  const counts = { all: 0, active: 0 };
  for (const row of countRows) {
    counts[row._id] = row.count;
    counts.all += row.count;
    if (ACTIVE.includes(row._id)) counts.active += row.count;
  }

  const listFilter = { ...filter };
  if (query.status === 'active') listFilter.status = { $in: ACTIVE };
  else if (query.status) listFilter.status = query.status;

  const [orders, total] = await Promise.all([
    Order.find(listFilter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * PAGE_SIZE)
      .limit(PAGE_SIZE)
      .select('-statusHistory -stockReserved')
      .populate('payment', 'method status walletProvider'),
    Order.countDocuments(listFilter),
  ]);

  return {
    items: orders.map(S.orderSummary),
    total,
    page,
    page_size: PAGE_SIZE,
    counts,
    // ObjectIds sort by creation time, so the dashboard can compare ids to spot new orders
    latest_id: latest ? String(latest._id) : '',
  };
}

/* ───────────────────────── Detail ───────────────────────── */

async function findOrder(idOrNumber) {
  const order = mongoose.isValidObjectId(idOrNumber)
    ? await withPayment(Order.findById(idOrNumber))
    : await withPayment(Order.findOne({ orderNumber: String(idOrNumber).toUpperCase() }));
  if (!order) throw ApiError.notFound('Order not found.');
  return order;
}

/** GET /admin/orders/:id — id or order number. */
async function get(idOrNumber) {
  const order = await findOrder(idOrNumber);
  const previousOrders = await Order.countDocuments({ phone: order.phone, _id: { $ne: order._id } });
  return S.orderFull(order, { previousOrders });
}

/* ───────────────────────── Status changes ───────────────────────── */

/** PATCH /admin/orders/:id/status { status, note } */
async function changeStatus(id, { status: next, note = '' }, admin) {
  const order = await findOrder(id);
  const current = order.status;

  if (!ORDER_TRANSITIONS[current].includes(next)) {
    throw ApiError.conflict(`Cannot move an order from “${current}” to “${next}”.`, 'INVALID_TRANSITION');
  }
  if (next === ORDER_STATUS.CONFIRMED && order.paymentMethod !== 'cod' && order.payment?.status !== PAYMENT_STATUS.VERIFIED) {
    throw ApiError.conflict('Verify the payment before confirming this order.', 'PAYMENT_NOT_VERIFIED');
  }
  if (next === ORDER_STATUS.CANCELLED && !note.trim()) {
    throw ApiError.badRequest('Give a reason for cancelling.', 'REASON_REQUIRED');
  }

  await applyStatus(order, next, note.trim(), admin);

  if (next === ORDER_STATUS.CANCELLED && order.payment?.status === PAYMENT_STATUS.VERIFIED) {
    await Payment.updateOne({ _id: order.payment._id }, { $set: { note: 'Refund due: order cancelled after payment was verified' } });
  }
  return get(order._id);
}

/** Writes the status atomically (guards against two people clicking at once). */
async function applyStatus(order, next, note, admin) {
  const set = { status: next };
  if (next === ORDER_STATUS.CANCELLED) set.cancelReason = note;

  const updated = await Order.findOneAndUpdate(
    { _id: order._id, status: order.status },
    { $set: set, $push: { statusHistory: event(next, note, admin) } },
    { returnDocument: 'after' }
  );
  if (!updated) throw ApiError.conflict('This order was just updated by someone else. Refresh and try again.', 'STALE_ORDER');

  if (next === ORDER_STATUS.CANCELLED) await onCancelled(updated, admin);

  // Cash is recorded as collected when the order is delivered
  if (next === ORDER_STATUS.DELIVERED && updated.paymentMethod === 'cod') {
    await Payment.updateOne(
      { order: updated._id, status: PAYMENT_STATUS.PENDING },
      { $set: { status: PAYMENT_STATUS.COLLECTED, verifiedBy: admin?._id ?? null, verifiedAt: new Date() } }
    );
  }
  return updated;
}

/** Puts reserved stock back and returns the promo use — once per order. */
async function onCancelled(order, admin) {
  const claimed = await Order.findOneAndUpdate({ _id: order._id, stockRestored: false }, { $set: { stockRestored: true } });
  if (!claimed) return;
  const needs = new Map(order.stockReserved.map((r) => [String(r.variant), r.qty]));
  await stockService.release(needs, { orderId: order._id, orderNumber: order.orderNumber, by: admin?._id ?? null });
  if (order.promoCode && order.discount > 0) await promoService.release(order.promoCode);
}

/* ───────────────────────── Delete ───────────────────────── */

/**
 * DELETE /admin/orders/:id — removes the order and its payment for good.
 * Stock the order still holds is put back first (not for delivered orders: those goods are gone),
 * and contact messages that mention it keep their order number but lose the link.
 */
async function remove(id) {
  const order = await findOrder(id);

  if (order.status !== ORDER_STATUS.DELIVERED) {
    const claimed = await Order.findOneAndUpdate({ _id: order._id, stockRestored: false }, { $set: { stockRestored: true } });
    if (claimed) {
      const needs = new Map(order.stockReserved.map((r) => [String(r.variant), r.qty]));
      await stockService.release(needs, { orderId: null, orderNumber: `${order.orderNumber} deleted`, by: null });
      if (order.promoCode && order.discount > 0) await promoService.release(order.promoCode);
    }
  }

  const { ContactMessage } = require('../models');
  await Promise.all([
    Payment.deleteMany({ order: order._id }),
    ContactMessage.updateMany({ order: order._id }, { $set: { order: null } }),
  ]);
  await Order.deleteOne({ _id: order._id });
  return { id: String(order._id), order_number: order.orderNumber, deleted: true };
}

/* ───────────────────────── Packing slip ───────────────────────── */

async function packingSlipHtml(id) {
  const order = await findOrder(id);
  const esc = (s = '') => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const rows = order.items
    .map((i) => `<tr><td>${esc(i.name)}<br><small>${esc(i.variantLabel)} · ${esc(i.sku)}</small></td><td>${i.qty}</td><td>☐</td></tr>`)
    .join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(order.orderNumber)}</title>
<style>body{font-family:system-ui,sans-serif;max-width:720px;margin:24px auto;color:#111}h1{margin:0}table{width:100%;border-collapse:collapse;margin-top:16px}td,th{border-bottom:1px solid #ddd;padding:8px;text-align:left}small{color:#555}.tag{display:inline-block;padding:2px 8px;border:1px solid #111;border-radius:4px;font-weight:600}</style>
</head><body onload="window.print()">
<h1>${esc(order.orderNumber)}</h1>
<p><span class="tag">${order.deliverySlot === 'express' ? 'EXPRESS 30 MIN' : 'EVENING 6–9 PM'}</span> &nbsp; ${new Date(order.createdAt).toLocaleString('en-PK')}</p>
<p><strong>${esc(order.customerName)}</strong> · ${esc(order.phone)}<br>${esc(order.address.fullAddress)}</p>
<p>Delivery instruction: <strong>${esc(order.riderInstruction)}</strong>${order.deliveryNote ? `<br>Note: ${esc(order.deliveryNote)}` : ''}</p>
<table><thead><tr><th>Item</th><th>Qty</th><th>Packed</th></tr></thead><tbody>${rows}</tbody></table>
<p style="text-align:right;font-size:18px"><strong>Total: Rs. ${order.total.toLocaleString('en-PK')}</strong> (${order.paymentMethod.toUpperCase()})</p>
</body></html>`;
}

module.exports = { list, get, findOrder, changeStatus, applyStatus, remove, packingSlipHtml };
