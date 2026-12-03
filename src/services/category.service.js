const { Category, Product } = require('../models');
const uploadService = require('./upload.service');
const ApiError = require('../utils/ApiError');
const { slugify } = require('../utils/slug');
const S = require('../serializers');

async function activeProductCounts() {
  const rows = await Product.aggregate([{ $match: { isActive: true } }, { $group: { _id: '$category', n: { $sum: 1 } } }]);
  return new Map(rows.map((r) => [r._id, r.n]));
}

/** GET /admin/categories — in display order, with active product counts. */
async function list() {
  const [categories, counts] = await Promise.all([Category.find().sort({ sortOrder: 1, name: 1 }), activeProductCounts()]);
  return categories.map((c) => S.category(c, counts.get(c._id) || 0));
}

async function serialize(category) {
  const n = await Product.countDocuments({ category: category._id, isActive: true });
  return S.category(category, n);
}

/** POST /admin/categories { name, name_urdu, tagline, image_url, id? } */
async function create(body) {
  const id = slugify(body.id || body.name);
  if (!id) throw ApiError.badRequest('Category name is required.');
  if (await Category.exists({ _id: id })) throw ApiError.conflict('A category with this slug exists.');
  const last = await Category.findOne().sort({ sortOrder: -1 }).select('sortOrder').lean();
  const category = await Category.create({
    _id: id,
    name: body.name,
    nameUrdu: body.name_urdu || '',
    tagline: body.tagline || '',
    image: body.image_url || '',
    sortOrder: (last?.sortOrder ?? 0) + 1,
    isActive: true,
  });
  return serialize(category);
}

/** PATCH /admin/categories/:id — fields, or { move: 'up' | 'down' } to reorder. */
async function update(id, body) {
  const category = await Category.findById(id);
  if (!category) throw ApiError.notFound('Category not found.');

  if (body.move) {
    const sorted = await Category.find().sort({ sortOrder: 1, name: 1 });
    // Normalise to 1..n first so swaps always work
    sorted.forEach((c, i) => (c.sortOrder = i + 1));
    const i = sorted.findIndex((c) => c._id === id);
    const j = i + (body.move === 'up' ? -1 : 1);
    if (sorted[j]) [sorted[i].sortOrder, sorted[j].sortOrder] = [sorted[j].sortOrder, sorted[i].sortOrder];
    await Category.bulkWrite(sorted.map((c) => ({ updateOne: { filter: { _id: c._id }, update: { $set: { sortOrder: c.sortOrder } } } })));
    category.sortOrder = sorted[i].sortOrder;
  }

  const oldImage = category.image;
  const map = { name: 'name', name_urdu: 'nameUrdu', tagline: 'tagline', image_url: 'image', is_active: 'isActive' };
  for (const [from, to] of Object.entries(map)) if (body[from] !== undefined) category[to] = body[from];
  await category.save();
  if (body.image_url !== undefined) await uploadService.deleteRemoved([oldImage], [category.image]);
  return serialize(category);
}

/** DELETE only deactivates (spec). */
async function deactivate(id) {
  return update(id, { is_active: false });
}

/**
 * DELETE /admin/categories/:id — removes the category for good, with its Cloudinary image.
 * Refused while any product (live or hidden) still uses it, so no product is left without a category.
 */
async function remove(id) {
  const category = await Category.findById(id);
  if (!category) throw ApiError.notFound('Category not found.');

  const products = await Product.countDocuments({ category: id });
  if (products) {
    throw ApiError.conflict(
      `${category.name} still has ${products} ${products === 1 ? 'product' : 'products'}. Move ${products === 1 ? 'it' : 'them'} to another category or delete ${products === 1 ? 'it' : 'them'} first.`,
      'CATEGORY_NOT_EMPTY'
    );
  }

  await Category.deleteOne({ _id: id });
  await uploadService.deleteRemoved([category.image], []);
  return { id, name: category.name, deleted: true };
}

module.exports = { list, create, update, deactivate, remove };
