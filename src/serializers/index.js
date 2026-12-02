/**
 * Database documents -> the exact JSON shapes the admin dashboard reads
 * (snake_case, string ids, phones as +92…). Mirrors dashboard/m/src/api/mock.js.
 */
const { toPlus92 } = require('../utils/phone');
const { ORDER_TRANSITIONS } = require('../utils/constants');

const sid = (v) => (v == null ? null : String(v._id ?? v));
const iso = (d) => (d ? new Date(d).toISOString() : null);
const nameOf = (ref, fallback = 'system') => (ref && typeof ref === 'object' && ref.name ? ref.name : fallback);

/* ── Admin user ─────────────────────────────────────── */
// Single admin type: reported as "owner" so the dashboard shows every screen.
const adminUser = (a) => ({ id: sid(a), name: a.name, email: a.email, role: 'owner' });

/* ── Catalog ────────────────────────────────────────── */
const category = (c, productCount = 0) => ({
  id: c._id,
  name: c.name,
  name_urdu: c.nameUrdu || '',
  tagline: c.tagline || '',
  image_url: c.image || '',
  sort_order: c.sortOrder ?? 0,
  is_active: c.isActive,
  product_count: productCount,
});

const variant = (v) => ({
  id: sid(v),
  product_id: v.product && typeof v.product === 'object' ? v.product._id : v.product,
  label: v.label,
  sku: v.sku,
  price: v.price,
  old_price: v.oldPrice ?? null,
  stock_qty: v.stockQty,
  is_active: v.isActive,
});

/** GET /admin/variants row: variant + its product, with the low-stock flag. */
const stockRow = (v, lowThreshold) => {
  const p = v.product && typeof v.product === 'object' ? v.product : null;
  return {
    ...variant(v),
    product_name: p?.name ?? null,
    brand: p?.brand ?? null,
    category_id: p?.category ?? null,
    product_active: p ? p.isActive : null,
    low: v.isActive && v.stockQty <= lowThreshold,
  };
};

const product = (p, variants, { lowThreshold, categoryName }) => {
  const vs = variants.map(variant);
  const active = vs.filter((v) => v.is_active);
  const prices = (active.length ? active : vs).map((v) => v.price);
  return {
    id: p._id,
    name: p.name,
    brand: p.brand || '',
    category_id: p.category,
    category_name: categoryName || p.category,
    description: p.description || '',
    origin: p.origin || '',
    shelf_life: p.shelfLife || '',
    badge: p.badge || '',
    image_url: p.image || '',
    default_variant_index: p.defaultVariantIndex ?? 0,
    is_active: p.isActive,
    images: (p.gallery || []).map((g, i) => ({ id: i + 1, url: g.url, sort_order: i })),
    variants: vs,
    price_min: prices.length ? Math.min(...prices) : 0,
    price_max: prices.length ? Math.max(...prices) : 0,
    total_stock: vs.reduce((s, v) => s + v.stock_qty, 0),
    low_stock_variants: vs.filter((v) => v.is_active && v.stock_qty <= lowThreshold).length,
  };
};

const bundle = (b, variantsById = new Map()) => ({
  id: b._id,
  name: b.name,
  subtitle: b.subtitle || '',
  price: b.price,
  old_price: b.oldPrice ?? null,
  savings: (b.oldPrice || b.price) - b.price,
  tag: b.tag || '',
  image_url: b.image || '',
  is_active: b.isActive,
  items: (b.items || []).map((i) => {
    const v = i.variant ? variantsById.get(sid(i.variant)) : null;
    return {
      variant_id: sid(i.variant),
      qty: i.qty,
      display_text: i.displayText,
      sku: v?.sku ?? null,
      stock_qty: v?.stockQty ?? null,
      variant_price: v?.price ?? null,
    };
  }),
});

const stockMovement = (m) => ({
  id: sid(m),
  variant_id: sid(m.variant),
  sku: m.sku,
  delta: m.change,
  qty_after: m.after,
  reason: m.reason,
  by: nameOf(m.by),
  created_at: iso(m.createdAt),
});

/* ── Orders & payments ──────────────────────────────── */
const payment = (p) =>
  p
    ? {
        id: sid(p),
        order_id: sid(p.order),
        method: p.method,
        wallet_number: p.walletNumber ? toPlus92(p.walletNumber) : null,
        wallet_provider: p.walletProvider || null,
        transaction_ref: p.transactionRef || null,
        amount: p.amount,
        status: p.status,
        verified_by: p.verifiedBy ? nameOf(p.verifiedBy) : null,
        verified_at: iso(p.verifiedAt),
        note: p.note || '',
      }
    : null;

const orderSummary = (o) => ({
  id: sid(o),
  order_number: o.orderNumber,
  created_at: iso(o.createdAt),
  customer_name: o.customerName,
  customer_phone: toPlus92(o.phone),
  area_name: o.address.areaName,
  area_id: sid(o.address.area),
  delivery_slot: o.deliverySlot,
  total: o.total,
  status: o.status,
  item_count: o.items.reduce((s, i) => s + i.qty, 0),
  payment: o.payment
    ? { id: sid(o.payment), method: o.payment.method, status: o.payment.status, wallet_provider: o.payment.walletProvider || null }
    : { id: null, method: o.paymentMethod, status: 'pending', wallet_provider: null },
});

const orderFull = (o, { previousOrders = 0 } = {}) => ({
  id: sid(o),
  order_number: o.orderNumber,
  customer_name: o.customerName,
  customer_phone: toPlus92(o.phone),
  address_line: o.address.addressLine,
  landmark: o.address.landmark || '',
  area_id: sid(o.address.area),
  area_name: o.address.areaName,
  city_name: o.address.city,
  delivery_slot: o.deliverySlot,
  rider_instruction: o.riderInstruction,
  delivery_note: o.deliveryNote || '',
  subtotal: o.subtotal,
  discount: o.discount,
  delivery_fee: o.deliveryFee,
  total: o.total,
  promo_code: o.promoCode || null,
  status: o.status,
  cancel_reason: o.cancelReason || null,
  created_at: iso(o.createdAt),
  items: o.items.map((i) => ({
    id: sid(i),
    variant_id: sid(i.variant),
    bundle_id: i.bundle || null,
    name: i.name,
    variant_label: i.variantLabel || '',
    sku: i.sku || '',
    unit_price: i.unitPrice,
    qty: i.qty,
    line_total: i.lineTotal,
  })),
  payment: payment(o.payment),
  events: (o.statusHistory || []).map((e) => ({
    id: sid(e),
    order_id: sid(o),
    status: e.status,
    note: e.note || '',
    changed_by: e.changedByName || 'system',
    created_at: iso(e.createdAt),
  })),
  customer_previous_orders: previousOrders,
  next_statuses: ORDER_TRANSITIONS[o.status] || [],
});

/* ── Operations ─────────────────────────────────────── */
const promo = (p, usedCount = 0) => ({
  id: sid(p),
  code: p.code,
  type: p.type,
  value: p.value,
  min_subtotal: p.minSubtotal || 0,
  max_discount: p.maxDiscount ?? null,
  starts_at: iso(p.startsAt),
  ends_at: iso(p.endsAt),
  usage_limit: p.usageLimit ?? null,
  per_customer_limit: p.perCustomerLimit ?? null,
  is_active: p.isActive,
  created_at: iso(p.createdAt),
  used_count: usedCount,
});

const city = (c) => ({ id: sid(c), name: c.name });

const area = (a, orders30d) => ({
  id: sid(a),
  city_id: sid(a.city),
  name: a.name,
  is_active: a.isActive,
  delivery_fee_override: a.deliveryFeeOverride ?? null,
  ...(orders30d === undefined ? {} : { orders_30d: orders30d }),
});

const message = (m) => ({
  id: sid(m),
  name: m.name,
  phone: toPlus92(m.phone),
  topic: m.topic,
  order_number: m.orderNumber || '',
  order_id: m.order ? sid(m.order) : null,
  message: m.message,
  status: m.status,
  handled_by: m.handledBy ? nameOf(m.handledBy, null) : null,
  created_at: iso(m.createdAt),
});

module.exports = {
  sid,
  adminUser,
  category,
  variant,
  stockRow,
  product,
  bundle,
  stockMovement,
  payment,
  orderSummary,
  orderFull,
  promo,
  city,
  area,
  message,
};
