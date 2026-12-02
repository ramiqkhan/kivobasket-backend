const { Order, Variant, ContactMessage } = require('../models');
const settingsService = require('./settings.service');

const TZ = 'Asia/Karachi';
const PKT_OFFSET = '+05:00';

/** Today's date in Pakistan as YYYY-MM-DD. */
function todayPkt() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
}

function eachDay(from, to) {
  const days = [];
  for (let d = new Date(`${from}T12:00:00Z`); d <= new Date(`${to}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1)) {
    days.push(d.toISOString().slice(0, 10));
  }
  return days;
}

/**
 * GET /admin/stats?from=YYYY-MM-DD&to=YYYY-MM-DD (Pakistan days; defaults to today).
 * Revenue, average basket and breakdowns exclude cancelled orders.
 */
async function getStats({ from, to } = {}) {
  from = from || todayPkt();
  to = to || from;
  const start = new Date(`${from}T00:00:00.000${PKT_OFFSET}`);
  const end = new Date(`${to}T23:59:59.999${PKT_OFFSET}`);

  const inRange = { createdAt: { $gte: start, $lte: end } };
  const live = { ...inRange, status: { $ne: 'cancelled' } };
  const { low_stock_threshold: lowThreshold } = await settingsService.getAll();

  const [totals, byStatus, bySlot, byPayment, byArea, topProducts, daily, pending, lowStock, outOfStock, newMessages, active] =
    await Promise.all([
      Order.aggregate([
        { $match: live },
        { $group: { _id: null, orders: { $sum: 1 }, revenue: { $sum: '$total' }, discount: { $sum: '$discount' }, fees: { $sum: '$deliveryFee' } } },
      ]),
      Order.aggregate([{ $match: inRange }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
      Order.aggregate([{ $match: live }, { $group: { _id: '$deliverySlot', count: { $sum: 1 } } }]),
      Order.aggregate([{ $match: live }, { $group: { _id: '$paymentMethod', count: { $sum: 1 } } }]),
      Order.aggregate([
        { $match: live },
        { $group: { _id: '$address.areaName', orders: { $sum: 1 }, revenue: { $sum: '$total' } } },
        { $sort: { orders: -1 } },
        { $limit: 8 },
      ]),
      Order.aggregate([
        { $match: live },
        { $unwind: '$items' },
        {
          $group: {
            _id: { $ifNull: ['$items.product', { $ifNull: ['$items.bundle', '$items.name'] }] },
            name: { $first: '$items.name' },
            qty: { $sum: '$items.qty' },
            revenue: { $sum: '$items.lineTotal' },
          },
        },
        { $sort: { revenue: -1 } },
        { $limit: 6 },
      ]),
      Order.aggregate([
        { $match: live },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: TZ } },
            orders: { $sum: 1 },
            revenue: { $sum: '$total' },
          },
        },
      ]),
      // Live counters, not tied to the date range
      Order.countDocuments({ status: 'payment_pending' }),
      Variant.countDocuments({ isActive: true, stockQty: { $lte: lowThreshold } }),
      Variant.countDocuments({ isActive: true, stockQty: 0 }),
      ContactMessage.countDocuments({ status: 'new' }),
      Order.countDocuments({ status: { $in: ['confirmed', 'packing', 'out_for_delivery'] } }),
    ]);

  const t = totals[0] || { orders: 0, revenue: 0, discount: 0, fees: 0 };
  const toMap = (rows) => Object.fromEntries(rows.map((r) => [r._id, r.count]));
  const statusMap = toMap(byStatus);
  const orderCount = byStatus.reduce((s, r) => s + r.count, 0);
  const dailyMap = new Map(daily.map((d) => [d._id, d]));

  return {
    from,
    to,
    order_count: orderCount,
    revenue: t.revenue,
    avg_basket: t.orders ? Math.round(t.revenue / t.orders) : 0,
    cancelled_count: statusMap.cancelled || 0,
    discount_given: t.discount,
    delivery_fees: t.fees,
    by_status: statusMap,
    by_slot: toMap(bySlot),
    by_payment: toMap(byPayment),
    top_products: topProducts.map((p) => ({ name: p.name, qty: p.qty, revenue: p.revenue })),
    by_area: byArea.map((a) => ({ area: a._id, orders: a.orders, revenue: a.revenue })),
    daily: eachDay(from, to).map((date) => ({ date, orders: dailyMap.get(date)?.orders || 0, revenue: dailyMap.get(date)?.revenue || 0 })),
    pending_payments: pending,
    low_stock_count: lowStock,
    out_of_stock_count: outOfStock,
    new_messages: newMessages,
    active_orders: active,
  };
}

module.exports = { getStats };
