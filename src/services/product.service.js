const { Product, Variant, Category } = require('../models');
const uploadService = require('./upload.service');
const stockService = require('./stock.service');
const settingsService = require('./settings.service');
const ApiError = require('../utils/ApiError');
const { escapeRegex } = require('../utils/pagination');
const { slugify, uniqueSlug } = require('../utils/slug');
const S = require('../serializers');

/* ── Products ───────────────────────────────────────── */

async function serializeMany(products) {
  const ids = products.map((p) => p._id);
  const [variants, categories, settings] = await Promise.all([
    Variant.find({ product: { $in: ids } }).sort({ sortOrder: 1, price: 1 }).lean(),
    Category.find({ _id: { $in: [...new Set(products.map((p) => p.category))] } }).select('name').lean(),
    settingsService.getAll(),
  ]);
  const byProduct = new Map();
  for (const v of variants) {
    if (!byProduct.has(v.product)) byProduct.set(v.product, []);
    byProduct.get(v.product).push(v);
  }
  const catNames = new Map(categories.map((c) => [c._id, c.name]));
  return products.map((p) =>
    S.product(p, byProduct.get(p._id) || [], { lowThreshold: settings.low_stock_threshold, categoryName: catNames.get(p.category) })
  );
}

/** GET /admin/products?category=&q= — q matches name, brand or a variant SKU. */
async function list(query = {}) {
  const filter = {};
  if (query.category) filter.category = query.category;
  if (query.q) {
    const rx = new RegExp(escapeRegex(query.q.trim()), 'i');
    const bySku = await Variant.find({ sku: rx }).distinct('product');
    filter.$or = [{ name: rx }, { brand: rx }, { _id: { $in: bySku } }];
  }
  const products = await Product.find(filter).sort({ sortOrder: 1, name: 1 }).lean();
  return serializeMany(products);
}

async function get(id) {
  const product = await Product.findById(id).lean();
  if (!product) throw ApiError.notFound('Product not found.');
  return (await serializeMany([product]))[0];
}

async function assertCategory(categoryId) {
  if (!categoryId) throw ApiError.badRequest('Pick a category.');
  if (!(await Category.exists({ _id: categoryId }))) throw ApiError.badRequest(`Category "${categoryId}" does not exist.`);
}

/** Dashboard body (snake_case) -> Product fields. */
function toFields(body) {
  const f = {};
  const map = {
    name: 'name',
    brand: 'brand',
    category_id: 'category',
    description: 'description',
    origin: 'origin',
    shelf_life: 'shelfLife',
    badge: 'badge',
    default_variant_index: 'defaultVariantIndex',
    is_active: 'isActive',
  };
  for (const [from, to] of Object.entries(map)) if (body[from] !== undefined) f[to] = body[from];
  if (body.image_url !== undefined) {
    f.image = body.image_url || '';
    f.imagePublicId = uploadService.publicIdFromUrl(body.image_url);
  }
  if (body.images !== undefined) {
    f.gallery = [...body.images]
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
      .map((img) => ({ url: img.url, publicId: uploadService.publicIdFromUrl(img.url) }));
  }
  return f;
}

/** POST /admin/products — variants are added separately via POST /products/:id/variants. */
async function create(body) {
  await assertCategory(body.category_id);
  const id = await uniqueSlug(Product, slugify(body.id || body.name));
  if (!id) throw ApiError.badRequest('Product name is required.');
  const last = await Product.findOne().sort({ sortOrder: -1 }).select('sortOrder').lean();
  await Product.create({ _id: id, isActive: true, defaultVariantIndex: 0, sortOrder: (last?.sortOrder ?? 0) + 1, ...toFields(body) });
  return get(id);
}

async function update(id, body) {
  const product = await Product.findById(id);
  if (!product) throw ApiError.notFound('Product not found.');
  if (body.category_id !== undefined) await assertCategory(body.category_id);

  const before = [product.image, ...product.gallery.map((g) => g.url)];
  product.set(toFields(body));
  await product.save();
  await uploadService.deleteRemoved(before, [product.image, ...product.gallery.map((g) => g.url)]);
  return get(id);
}

async function deactivate(id) {
  return update(id, { is_active: false });
}

/**
 * DELETE /admin/products/:id — removes the product for good: its variants, their stock history
 * and its Cloudinary images. Past orders keep their own copy of names and prices, and bundles
 * that contained a deleted variant keep the item text but stop deducting stock for it.
 * (To just hide a product from the store, use the Live toggle instead.)
 */
async function remove(id) {
  const product = await Product.findById(id);
  if (!product) throw ApiError.notFound('Product not found.');

  const variantIds = await Variant.find({ product: id }).distinct('_id');
  const { Bundle, StockMovement } = require('../models');
  await Promise.all([
    Bundle.updateMany({ 'items.variant': { $in: variantIds } }, { $set: { 'items.$[i].variant': null } }, { arrayFilters: [{ 'i.variant': { $in: variantIds } }] }),
    StockMovement.deleteMany({ variant: { $in: variantIds } }),
  ]);
  await Variant.deleteMany({ product: id });
  await Product.deleteOne({ _id: id });
  await uploadService.deleteRemoved([product.image, ...product.gallery.map((g) => g.url)], []);

  return { id, name: product.name, deleted: true, variants_deleted: variantIds.length };
}

/* ── Variants ───────────────────────────────────────── */

/** GET /admin/variants — every variant with its product, for Stock and bundle pickers. */
async function listVariants() {
  const [variants, settings] = await Promise.all([
    Variant.find().sort({ product: 1, sortOrder: 1, price: 1 }).populate('product', 'name brand category isActive').lean(),
    settingsService.getAll(),
  ]);
  return variants.map((v) => S.stockRow(v, settings.low_stock_threshold));
}

async function assertSkuFree(sku, exceptId = null) {
  const clash = await Variant.findOne({ sku, ...(exceptId ? { _id: { $ne: exceptId } } : {}) }).select('_id').lean();
  if (clash) throw ApiError.conflict(`SKU ${sku} already exists.`);
}

/** POST /admin/products/:id/variants { label, sku, price, old_price, stock_qty } */
async function createVariant(productId, body, admin) {
  if (!(await Product.exists({ _id: productId }))) throw ApiError.notFound('Product not found.');
  await assertSkuFree(body.sku);
  const count = await Variant.countDocuments({ product: productId });
  const variant = await Variant.create({
    product: productId,
    label: body.label,
    sku: body.sku,
    price: body.price,
    oldPrice: body.old_price ?? null,
    stockQty: body.stock_qty || 0,
    isActive: body.is_active ?? true,
    sortOrder: count,
  });
  await stockService.logOpening(variant, admin);
  return S.variant(variant);
}

/** PATCH /admin/variants/:id { label, sku, price, old_price, is_active } — stock has its own route. */
async function updateVariant(id, body) {
  const variant = await Variant.findById(id);
  if (!variant) throw ApiError.notFound('Variant not found.');
  if (body.sku !== undefined && body.sku !== variant.sku) await assertSkuFree(body.sku, variant._id);

  const map = { label: 'label', sku: 'sku', price: 'price', old_price: 'oldPrice', is_active: 'isActive' };
  for (const [from, to] of Object.entries(map)) if (body[from] !== undefined) variant[to] = body[from];
  await variant.save();
  return S.variant(variant);
}

async function deactivateVariant(id) {
  return updateVariant(id, { is_active: false });
}

/** POST /admin/variants/bulk-price { rows: [{ sku, price, old_price }] } */
async function bulkUpdatePrices(rows) {
  const results = [];
  for (const row of rows) {
    const sku = String(row.sku || '').trim().toUpperCase();
    const price = Math.round(Number(row.price));
    const variant = sku ? await Variant.findOne({ sku }) : null;
    if (!variant) {
      results.push({ sku: row.sku, ok: false, error: 'SKU not found' });
      continue;
    }
    if (!(price > 0)) {
      results.push({ sku, ok: false, error: 'Bad price' });
      continue;
    }
    const before = variant.price;
    variant.price = price;
    if (row.old_price !== undefined && row.old_price !== '') variant.oldPrice = Math.round(Number(row.old_price)) || null;
    await variant.save();
    results.push({ sku, ok: true, before, after: price });
  }
  return { updated: results.filter((r) => r.ok).length, results };
}

module.exports = {
  list,
  get,
  create,
  update,
  deactivate,
  remove,
  listVariants,
  createVariant,
  updateVariant,
  deactivateVariant,
  bulkUpdatePrices,
};
