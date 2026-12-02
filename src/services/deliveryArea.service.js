const { City, DeliveryArea, Order } = require('../models');
const ApiError = require('../utils/ApiError');
const { escapeRegex } = require('../utils/pagination');
const S = require('../serializers');

/** GET /admin/delivery-areas -> { cities, areas } with each area's orders in the last 30 days. */
async function list() {
  const since = new Date(Date.now() - 30 * 86400000);
  const [cities, areas, counts] = await Promise.all([
    City.find().sort({ sortOrder: 1, name: 1 }).lean(),
    DeliveryArea.find().sort({ sortOrder: 1, name: 1 }).lean(),
    Order.aggregate([{ $match: { createdAt: { $gte: since } } }, { $group: { _id: '$address.area', n: { $sum: 1 } } }]),
  ]);
  const byArea = new Map(counts.map((c) => [String(c._id), c.n]));
  return {
    cities: cities.map(S.city),
    areas: areas.map((a) => S.area(a, byArea.get(String(a._id)) || 0)),
  };
}

/** POST /admin/delivery-areas { city_id, name, delivery_fee_override } */
async function create(body) {
  if (!(await City.exists({ _id: body.city_id }))) throw ApiError.badRequest('Pick a city.');
  const name = body.name.trim();
  const clash = await DeliveryArea.findOne({ city: body.city_id, name: new RegExp(`^${escapeRegex(name)}$`, 'i') }).lean();
  if (clash) throw ApiError.conflict('This area already exists.');
  const area = await DeliveryArea.create({
    city: body.city_id,
    name,
    isActive: true,
    deliveryFeeOverride: body.delivery_fee_override ?? null,
  });
  return S.area(area, 0);
}

/** PATCH /admin/delivery-areas/:id { is_active, delivery_fee_override, name } */
async function update(id, body) {
  const area = await DeliveryArea.findById(id);
  if (!area) throw ApiError.notFound('Area not found.');
  if (body.is_active !== undefined) area.isActive = body.is_active;
  if (body.delivery_fee_override !== undefined) area.deliveryFeeOverride = body.delivery_fee_override;
  if (body.name !== undefined) area.name = body.name.trim();
  await area.save();
  return S.area(area);
}

module.exports = { list, create, update };
