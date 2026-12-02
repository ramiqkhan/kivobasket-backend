const { Bundle, Variant } = require('../models');
const uploadService = require('./upload.service');
const ApiError = require('../utils/ApiError');
const { slugify } = require('../utils/slug');
const S = require('../serializers');

async function serializeMany(bundles) {
  const ids = bundles.flatMap((b) => b.items.map((i) => i.variant).filter(Boolean));
  const variants = await Variant.find({ _id: { $in: ids } }).select('sku stockQty price').lean();
  const byId = new Map(variants.map((v) => [String(v._id), v]));
  return bundles.map((b) => S.bundle(b, byId));
}

async function list() {
  return serializeMany(await Bundle.find().sort({ sortOrder: 1, name: 1 }).lean());
}

async function get(id) {
  const bundle = await Bundle.findById(id).lean();
  if (!bundle) throw ApiError.notFound('Bundle not found.');
  return (await serializeMany([bundle]))[0];
}

/** Dashboard items [{ variant_id, qty, display_text }] -> stored items (variants checked). */
async function toItems(items = []) {
  const ids = items.map((i) => i.variant_id).filter(Boolean);
  if (ids.length) {
    const found = await Variant.countDocuments({ _id: { $in: ids } });
    if (found !== new Set(ids.map(String)).size) throw ApiError.badRequest('A bundle item points to a SKU that does not exist.');
  }
  return items.map((i) => ({ variant: i.variant_id || null, qty: i.qty || 1, displayText: i.display_text }));
}

function toFields(body) {
  const f = {};
  const map = { name: 'name', subtitle: 'subtitle', price: 'price', old_price: 'oldPrice', tag: 'tag', image_url: 'image', is_active: 'isActive' };
  for (const [from, to] of Object.entries(map)) if (body[from] !== undefined) f[to] = body[from];
  return f;
}

/** POST /admin/bundles — id is "bundle-<name>". */
async function create(body) {
  const id = `bundle-${slugify(body.name)}`;
  if (await Bundle.exists({ _id: id })) throw ApiError.conflict('A bundle with this name exists.');
  const last = await Bundle.findOne().sort({ sortOrder: -1 }).select('sortOrder').lean();
  await Bundle.create({ _id: id, isActive: true, sortOrder: (last?.sortOrder ?? 0) + 1, ...toFields(body), items: await toItems(body.items) });
  return get(id);
}

async function update(id, body) {
  const bundle = await Bundle.findById(id);
  if (!bundle) throw ApiError.notFound('Bundle not found.');
  const oldImage = bundle.image;
  bundle.set(toFields(body));
  if (body.items !== undefined) bundle.items = await toItems(body.items);
  await bundle.save();
  if (body.image_url !== undefined) await uploadService.deleteRemoved([oldImage], [bundle.image]);
  return get(id);
}

async function deactivate(id) {
  return update(id, { is_active: false });
}

module.exports = { list, create, update, deactivate };
