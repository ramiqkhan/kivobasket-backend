/**
 * Public storefront logic (frontend/Kivo-Basket-). Every price, discount, fee and total
 * is computed here from the database: whatever the browser sends is never trusted.
 */
const mongoose = require('mongoose');
const { Category, Product, Variant, Bundle, DeliveryArea, PromoCode, Order, Payment, ContactMessage, Counter } = require('../models');
const settingsService = require('./settings.service');
const ApiError = require('../utils/ApiError');
const { ORDER_STATUS, PAYMENT_STATUS } = require('../utils/constants');

const ORDER_NUMBER_OFFSET = 100000; // first order is KVO-100001

/* ───────────────────────── Catalog ───────────────────────── */

/**
 * GET /api/catalog — everything the storefront shows, in the same shape as its old
 * src/data/groceryCatalog.js so the pages need no layout changes.
 */
async function getCatalog() {
  const [categories, products, variants, bundles, areas, settings] = await Promise.all([
    Category.find({ isActive: true }).sort({ sortOrder: 1, name: 1 }).lean(),
    Product.find({ isActive: true }).sort({ sortOrder: 1, name: 1 }).lean(),
    Variant.find({ isActive: true }).sort({ sortOrder: 1, price: 1 }).lean(),
    Bundle.find({ isActive: true }).sort({ sortOrder: 1, name: 1 }).lean(),
    DeliveryArea.find({ isActive: true }).populate('city', 'name isActive sortOrder').sort({ sortOrder: 1, name: 1 }).lean(),
    settingsService.getAll(),
  ]);

  const liveCategories = new Set(categories.map((c) => c._id));
  const variantsByProduct = new Map();
  for (const v of variants) {
    if (!variantsByProduct.has(v.product)) variantsByProduct.set(v.product, []);
    variantsByProduct.get(v.product).push({
      id: String(v._id),
      code: v.code || '',
      label: v.label,
      sku: v.sku,
      price: v.price,
      oldPrice: v.oldPrice ?? null,
      inStock: v.stockQty > 0,
      maxQty: Math.min(v.stockQty, 50),
    });
  }

  // A product shows only if its category is live and it has at least one live variant
  const publicProducts = products
    .filter((p) => liveCategories.has(p.category) && variantsByProduct.has(p._id))
    .map((p) => {
      const vs = variantsByProduct.get(p._id);
      return {
        id: p._id,
        name: p.name,
        brand: p.brand || '',
        category: p.category,
        defaultVariantIndex: Math.min(p.defaultVariantIndex || 0, vs.length - 1),
        badge: p.badge || '',
        image: p.image || p.gallery?.[0]?.url || '',
        gallery: (p.gallery || []).map((g) => g.url),
        origin: p.origin || '',
        shelfLife: p.shelfLife || '',
        description: p.description || '',
        variants: vs,
      };
    });

  const productCount = new Map();
  for (const p of publicProducts) productCount.set(p.category, (productCount.get(p.category) || 0) + 1);

  // Bundle stock: every linked variant must have enough
  const componentIds = bundles.flatMap((b) => b.items.map((i) => i.variant).filter(Boolean));
  const components = await Variant.find({ _id: { $in: componentIds } }).select('stockQty isActive').lean();
  const componentById = new Map(components.map((v) => [String(v._id), v]));

  const liveAreas = areas.filter((a) => a.city && a.city.isActive);

  return {
    categories: categories.map((c) => ({
      id: c._id,
      name: c.name,
      urdu: c.nameUrdu || '',
      tag: c.tagline || '',
      image: c.image || '',
      productCount: productCount.get(c._id) || 0,
    })),
    products: publicProducts,
    bundles: bundles.map((b) => ({
      id: b._id,
      name: b.name,
      subtitle: b.subtitle || '',
      price: b.price,
      oldPrice: b.oldPrice ?? null,
      savings: b.oldPrice ? Math.max(0, b.oldPrice - b.price) : 0,
      tag: b.tag || '',
      image: b.image || '',
      items: b.items.map((i) => i.displayText),
      inStock: b.items.every((i) => {
        if (!i.variant) return true;
        const v = componentById.get(String(i.variant));
        return v && v.isActive && v.stockQty >= i.qty;
      }),
    })),
    deliveryAreas: liveAreas.map((a) => ({
      id: String(a._id),
      city: a.city.name,
      name: a.name,
      label: `${a.city.name} — ${a.name}`, // the exact string the storefront shows
      deliveryFee: a.deliveryFeeOverride ?? null, // null = use settings.delivery_fee
    })),
    settings,
  };
}

/* ───────────────────────── Promo codes ───────────────────────── */

function discountFor(promo, subtotal) {
  if (subtotal <= 0) return 0;
  let d = promo.type === 'percent' ? Math.round((subtotal * promo.value) / 100) : Math.min(promo.value, subtotal);
  if (promo.maxDiscount != null) d = Math.min(d, promo.maxDiscount);
  return Math.max(0, Math.min(d, subtotal));
}

/** Checks a code against all its rules. Never throws for a bad code; says why instead. */
async function checkPromo(code, subtotal, phone = null) {
  const promo = code ? await PromoCode.findOne({ code: String(code).trim().toUpperCase() }).lean() : null;
  const bad = (reason, message) => ({ valid: false, reason, message, discount: 0 });

  if (!promo || !promo.isActive) return bad('NOT_FOUND', 'This promo code is not valid.');
  const now = new Date();
  if (promo.startsAt && promo.startsAt > now) return bad('NOT_STARTED', 'This promo code is not active yet.');
  if (promo.endsAt && promo.endsAt < now) return bad('EXPIRED', 'This promo code has expired.');
  if (promo.usageLimit != null && promo.usedCount >= promo.usageLimit) return bad('USED_UP', 'This promo code has been fully used.');
  if (subtotal < (promo.minSubtotal || 0)) {
    return bad('MIN_SUBTOTAL', `Add Rs. ${(promo.minSubtotal - subtotal).toLocaleString('en-US')} more to use this code.`);
  }
  if (phone && promo.perCustomerLimit != null) {
    const used = await Order.countDocuments({ phone, promoCode: promo.code, status: { $ne: ORDER_STATUS.CANCELLED } });
    if (used >= promo.perCustomerLimit) return bad('ALREADY_USED', 'You have already used this promo code.');
  }

  return {
    valid: true,
    code: promo.code,
    type: promo.type,
    value: promo.value,
    maxDiscount: promo.maxDiscount ?? null,
    minSubtotal: promo.minSubtotal || 0,
    discount: discountFor(promo, subtotal),
    message: promo.type === 'percent' ? `${promo.value}% off applied` : `Rs. ${promo.value} off applied`,
  };
}

/* ───────────────────────── Pricing ───────────────────────── */

/**
 * Re-prices the cart from the database and lists anything that stops checkout
 * (unavailable, out of stock, price changed since the customer added it).
 */
async function priceCart(items) {
  const merged = new Map();
  for (const it of items) {
    const key = it.variantId ? `v:${it.variantId}` : `b:${it.bundleId}`;
    const prev = merged.get(key);
    merged.set(key, { ...it, qty: (prev?.qty || 0) + it.qty });
  }
  const lines = [...merged.values()];

  const [variants, bundles] = await Promise.all([
    Variant.find({ _id: { $in: lines.filter((l) => l.variantId).map((l) => l.variantId) } }).populate('product', 'name image isActive category').lean(),
    Bundle.find({ _id: { $in: lines.filter((l) => l.bundleId).map((l) => l.bundleId) } }).lean(),
  ]);
  const variantById = new Map(variants.map((v) => [String(v._id), v]));
  const bundleById = new Map(bundles.map((b) => [String(b._id), b]));
  const componentIds = bundles.flatMap((b) => b.items.map((i) => i.variant).filter(Boolean));
  const components = await Variant.find({ _id: { $in: componentIds } }).lean();
  const stockById = new Map([...variants, ...components].map((v) => [String(v._id), v]));

  const priced = [];
  const issues = [];
  const needs = new Map(); // variantId -> qty to take from stock
  const need = (id, qty) => needs.set(String(id), (needs.get(String(id)) || 0) + qty);

  for (const l of lines) {
    if (l.variantId) {
      const v = variantById.get(String(l.variantId));
      if (!v || !v.isActive || !v.product?.isActive) {
        issues.push({ type: 'unavailable', variantId: l.variantId, message: 'An item in your basket is no longer available.' });
        continue;
      }
      need(v._id, l.qty);
      if (l.unitPrice != null && l.unitPrice !== v.price) {
        issues.push({ type: 'repriced', variantId: l.variantId, message: `${v.product.name} (${v.label}) is now Rs. ${v.price.toLocaleString('en-US')}.` });
      }
      priced.push({
        kind: 'variant', variant: v._id, bundle: null, product: v.product._id, name: v.product.name, variantLabel: v.label,
        sku: v.sku, image: v.product.image || '', unitPrice: v.price, qty: l.qty, lineTotal: v.price * l.qty,
      });
    } else {
      const b = bundleById.get(String(l.bundleId));
      if (!b || !b.isActive) {
        issues.push({ type: 'unavailable', bundleId: l.bundleId, message: 'A rashan box in your basket is no longer available.' });
        continue;
      }
      for (const i of b.items) if (i.variant) need(i.variant, i.qty * l.qty);
      if (l.unitPrice != null && l.unitPrice !== b.price) {
        issues.push({ type: 'repriced', bundleId: l.bundleId, message: `${b.name} is now Rs. ${b.price.toLocaleString('en-US')}.` });
      }
      priced.push({
        kind: 'bundle', variant: null, bundle: b._id, product: null, name: b.name, variantLabel: b.subtitle || 'Rashan bundle',
        sku: `BUNDLE-${String(b._id).toUpperCase()}`, image: b.image || '', unitPrice: b.price, qty: l.qty, lineTotal: b.price * l.qty,
      });
    }
  }

  for (const [id, qty] of needs) {
    const v = stockById.get(id);
    if (!v || !v.isActive) issues.push({ type: 'unavailable', variantId: id, message: 'An item in a rashan box is no longer available.' });
    else if (v.stockQty < qty) {
      issues.push({ type: 'out_of_stock', variantId: id, available: v.stockQty, message: v.stockQty ? `Only ${v.stockQty} left of ${v.label}.` : `${v.label} is out of stock.` });
    }
  }

  return { lines: priced, issues, needs, subtotal: priced.reduce((s, l) => s + l.lineTotal, 0) };
}

async function deliveryFeeFor(area, subtotal, discount) {
  const s = await settingsService.getAll();
  const basis = s.free_delivery_after_discount ? subtotal - discount : subtotal;
  if (subtotal === 0 || basis >= s.free_delivery_threshold) return 0;
  return area?.deliveryFeeOverride ?? s.delivery_fee;
}

/* ───────────────────────── Checkout ───────────────────────── */

async function reserveStock(needs, orderId, orderNumber) {
  const done = [];
  try {
    for (const [variantId, qty] of needs) {
      const v = await Variant.findOneAndUpdate(
        { _id: variantId, isActive: true, stockQty: { $gte: qty } },
        { $inc: { stockQty: -qty } },
        { returnDocument: 'after' }
      );
      if (!v) throw ApiError.conflict('Some items just went out of stock. Please review your basket.', 'OUT_OF_STOCK');
      done.push({ v, qty });
    }
  } catch (err) {
    await Promise.all(done.map(({ v, qty }) => Variant.updateOne({ _id: v._id }, { $inc: { stockQty: qty } })));
    throw err;
  }
  const { StockMovement } = require('../models');
  await StockMovement.insertMany(
    done.map(({ v, qty }) => ({ variant: v._id, sku: v.sku, change: -qty, before: v.stockQty + qty, after: v.stockQty, reason: `Sold: ${orderNumber}`, order: orderId }))
  );
  return done;
}

/**
 * POST /api/orders — re-prices everything, reserves stock, saves the order + payment.
 * Wallet/Raast orders wait in "payment_pending" until the admin matches the TID.
 */
async function createOrder(input) {
  if (input.idempotencyKey) {
    const existing = await Order.findOne({ idempotencyKey: input.idempotencyKey });
    if (existing) return toOrderConfirmation(existing);
  }

  const area = await DeliveryArea.findById(input.areaId).populate('city', 'name isActive');
  if (!area || !area.isActive || !area.city?.isActive) throw ApiError.badRequest('We do not deliver to this area right now.', 'AREA_UNAVAILABLE');

  const cart = await priceCart(input.items);
  if (cart.issues.length) throw ApiError.conflict(cart.issues[0].message, 'CART_CHANGED', cart.issues);
  if (!cart.lines.length) throw ApiError.badRequest('Your basket is empty.');

  let promo = null;
  if (input.promoCode) {
    promo = await checkPromo(input.promoCode, cart.subtotal, input.phone);
    if (!promo.valid) throw ApiError.badRequest(promo.message, 'PROMO_INVALID');
  }
  const discount = promo?.discount || 0;
  const deliveryFee = await deliveryFeeFor(area, cart.subtotal, discount);
  const total = Math.max(0, cart.subtotal - discount + deliveryFee);

  // A TID can pay for one order only
  if (input.paymentMethod !== 'cod') {
    const reused = await Payment.exists({ transactionRef: input.transactionRef, status: { $ne: PAYMENT_STATUS.REJECTED } });
    if (reused) throw ApiError.conflict('This transaction ID has already been used for another order.', 'DUPLICATE_TID');
  }

  const orderId = new mongoose.Types.ObjectId();
  const orderNumber = `KVO-${ORDER_NUMBER_OFFSET + (await Counter.next('order'))}`;
  await reserveStock(cart.needs, orderId, orderNumber);

  let promoCounted = false;
  try {
    if (promo) {
      const r = await PromoCode.updateOne(
        { code: promo.code, isActive: true, $or: [{ usageLimit: null }, { $expr: { $lt: ['$usedCount', '$usageLimit'] } }] },
        { $inc: { usedCount: 1 } }
      );
      if (r.modifiedCount !== 1) throw ApiError.conflict('This promo code was just fully used.', 'PROMO_INVALID');
      promoCounted = true;
    }

    const isCod = input.paymentMethod === 'cod';
    const now = Date.now();
    const landmark = input.landmark ? ` (Near ${input.landmark})` : '';
    const order = new Order({
      _id: orderId,
      orderNumber,
      customerName: input.fullName,
      phone: input.phone,
      address: {
        area: area._id,
        areaName: area.name,
        city: area.city.name,
        addressLine: input.address,
        landmark: input.landmark || '',
        fullAddress: `${input.address}${landmark}, ${area.city.name} — ${area.name}`,
      },
      deliverySlot: input.deliverySlot,
      riderInstruction: input.riderInstruction,
      deliveryNote: input.deliveryNote || '',
      items: cart.lines,
      subtotal: cart.subtotal,
      discount,
      deliveryFee,
      total,
      promoCode: promo?.code || null,
      paymentMethod: input.paymentMethod,
      status: isCod ? ORDER_STATUS.CONFIRMED : ORDER_STATUS.PAYMENT_PENDING,
      statusHistory: [
        { status: ORDER_STATUS.PLACED, note: 'Order received from storefront', changedByName: 'customer', createdAt: new Date(now) },
        isCod
          ? { status: ORDER_STATUS.CONFIRMED, note: 'Cash on delivery: confirmed automatically', changedByName: 'system', createdAt: new Date(now + 1) }
          : { status: ORDER_STATUS.PAYMENT_PENDING, note: 'Waiting for TID check against statement', changedByName: 'system', createdAt: new Date(now + 1) },
      ],
      stockReserved: [...cart.needs].map(([variant, qty]) => ({ variant, qty })),
      idempotencyKey: input.idempotencyKey,
    });
    const payment = new Payment({
      order: orderId,
      method: input.paymentMethod,
      walletNumber: input.paymentMethod === 'wallet' ? input.walletNumber : null,
      transactionRef: isCod ? null : input.transactionRef,
      amount: total,
    });
    order.payment = payment._id;
    await order.save();
    await payment.save();
    return toOrderConfirmation(order);
  } catch (err) {
    // Undo: stock back, promo use back, no half-saved records
    await Promise.all([...cart.needs].map(([id, qty]) => Variant.updateOne({ _id: id }, { $inc: { stockQty: qty } })));
    const { StockMovement } = require('../models');
    await StockMovement.deleteMany({ order: orderId });
    if (promoCounted) await PromoCode.updateOne({ code: promo.code, usedCount: { $gt: 0 } }, { $inc: { usedCount: -1 } });
    await Promise.all([Order.deleteOne({ _id: orderId }), Payment.deleteMany({ order: orderId })]);
    if (err?.code === 11000 && input.idempotencyKey) {
      const existing = await Order.findOne({ idempotencyKey: input.idempotencyKey });
      if (existing) return toOrderConfirmation(existing);
    }
    throw err;
  }
}

/** What the checkout page needs back: the real order number and the totals actually charged. */
function toOrderConfirmation(o) {
  return {
    orderNumber: o.orderNumber,
    status: o.status,
    subtotal: o.subtotal,
    discount: o.discount,
    deliveryFee: o.deliveryFee,
    total: o.total,
    paymentMethod: o.paymentMethod,
    deliverySlot: o.deliverySlot,
    address: o.address.fullAddress,
    placedAt: o.createdAt,
  };
}

/* ───────────────────────── Tracking ───────────────────────── */

/** GET /api/orders/:orderNumber?phone= — the phone must match, so order numbers can't be guessed. */
async function trackOrder(orderNumber, phone) {
  const o = await Order.findOne({ orderNumber, phone }).populate('payment', 'status').lean();
  if (!o) throw ApiError.notFound('No order found with this number and mobile number.', 'ORDER_NOT_FOUND');
  return {
    orderNumber: o.orderNumber,
    status: o.status,
    isActive: !['delivered', 'cancelled'].includes(o.status),
    cancelReason: o.status === 'cancelled' ? o.cancelReason || '' : undefined,
    history: o.statusHistory.map((e) => ({ status: e.status, at: e.createdAt })),
    address: o.address.fullAddress,
    deliverySlot: o.deliverySlot,
    items: o.items.map((i) => ({ name: i.name, variantLabel: i.variantLabel, qty: i.qty, lineTotal: i.lineTotal })),
    subtotal: o.subtotal,
    discount: o.discount,
    deliveryFee: o.deliveryFee,
    total: o.total,
    paymentMethod: o.paymentMethod,
    paymentStatus: o.payment?.status ?? null,
    placedAt: o.createdAt,
  };
}

/* ───────────────────────── Contact form ───────────────────────── */

async function createContactMessage(input) {
  const order = input.orderNumber ? await Order.findOne({ orderNumber: input.orderNumber }).select('_id').lean() : null;
  const msg = await ContactMessage.create({ ...input, orderNumber: input.orderNumber || null, order: order?._id ?? null });
  return { reference: `TKT-${String(msg._id).slice(-5).toUpperCase()}`, createdAt: msg.createdAt };
}

module.exports = { getCatalog, checkPromo, priceCart, createOrder, trackOrder, createContactMessage };
