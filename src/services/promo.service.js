const { PromoCode, Order } = require('../models');
const ApiError = require('../utils/ApiError');
const S = require('../serializers');

/** How many non-cancelled orders used each code. */
async function usageByCode(codes) {
  const rows = await Order.aggregate([
    { $match: { promoCode: { $in: codes }, status: { $ne: 'cancelled' } } },
    { $group: { _id: '$promoCode', n: { $sum: 1 } } },
  ]);
  return new Map(rows.map((r) => [r._id, r.n]));
}

async function serialize(promo) {
  const used = await usageByCode([promo.code]);
  return S.promo(promo, used.get(promo.code) || 0);
}

async function list() {
  const promos = await PromoCode.find().sort({ createdAt: -1 }).lean();
  const used = await usageByCode(promos.map((p) => p.code));
  return promos.map((p) => S.promo(p, used.get(p.code) || 0));
}

const FIELDS = {
  type: 'type',
  value: 'value',
  min_subtotal: 'minSubtotal',
  max_discount: 'maxDiscount',
  starts_at: 'startsAt',
  ends_at: 'endsAt',
  usage_limit: 'usageLimit',
  per_customer_limit: 'perCustomerLimit',
  is_active: 'isActive',
};

function toFields(body) {
  const f = {};
  for (const [from, to] of Object.entries(FIELDS)) if (body[from] !== undefined) f[to] = body[from];
  return f;
}

/** POST /admin/promo-codes */
async function create(body) {
  if (await PromoCode.exists({ code: body.code })) throw ApiError.conflict(`${body.code} already exists.`);
  const promo = await PromoCode.create({ code: body.code, isActive: true, ...toFields(body) });
  return serialize(promo);
}

/** PATCH /admin/promo-codes/:id */
async function update(id, body) {
  const promo = await PromoCode.findById(id);
  if (!promo) throw ApiError.notFound('Promo code not found.');
  promo.set(toFields(body));
  if (promo.type === 'percent' && promo.value > 90) throw ApiError.badRequest('Percent off cannot be above 90.');
  await promo.save();
  return serialize(promo);
}

/** Gives back one use of a code (called when an order that used it is cancelled). */
async function release(code) {
  if (!code) return;
  await PromoCode.updateOne({ code, usedCount: { $gt: 0 } }, { $inc: { usedCount: -1 } });
}

module.exports = { list, create, update, release };
