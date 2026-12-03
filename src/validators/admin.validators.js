const { z, objectId, numberish, wholeRupees, optionalRupees, text, url } = require('./common');
const { ORDER_STATUS, PAYMENT_METHODS, DELIVERY_SLOTS, PROMO_TYPES } = require('../utils/constants');

/* ── Auth ───────────────────────────────────────────── */
const loginSchema = z.object({
  email: z.email('Enter a valid email.').trim().toLowerCase(),
  password: z.string().min(1, 'Enter your password.'),
});
const changePasswordSchema = z.object({
  current_password: z.string().min(1),
  new_password: z.string().min(8, 'Password must be at least 8 characters.').max(100),
});

/* ── Orders & payments ──────────────────────────────── */
const listOrdersQuery = z.object({
  page: z.coerce.number().int().min(1).optional(),
  status: z.enum([...Object.values(ORDER_STATUS), 'active']).optional(),
  area: objectId.optional(),
  payment: z.enum(PAYMENT_METHODS).optional(),
  slot: z.enum(DELIVERY_SLOTS).optional(),
  q: text(100).optional(),
});
const orderStatusSchema = z.object({
  status: z.enum(Object.values(ORDER_STATUS)),
  note: text(500).optional().default(''),
});
const paymentSchema = z.object({
  status: z.enum(['verified', 'rejected', 'collected']),
  note: text(500).optional().default(''),
});
const statsQuery = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD').optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD').optional(),
});

/* ── Categories ─────────────────────────────────────── */
const categoryFields = {
  name: text(100).min(2, 'Category name is required.'),
  name_urdu: text(100).optional(),
  tagline: text(200).optional(),
  image_url: url.optional(),
  is_active: z.boolean().optional(),
};
const createCategorySchema = z.object({ id: text(80).optional(), ...categoryFields });
const updateCategorySchema = z.object({ ...categoryFields, move: z.enum(['up', 'down']).optional() }).partial();

/* ── Products & variants ────────────────────────────── */
const productFields = {
  name: text(150).min(2, 'Product name is required.'),
  brand: text(80).optional(),
  category_id: text(80).optional(),
  description: text(3000).optional(),
  origin: text(200).optional(),
  shelf_life: text(100).optional(),
  badge: text(60).optional(),
  image_url: url.optional(),
  images: z.array(z.object({ url: url.min(1), sort_order: z.number().int().optional() })).max(12).optional(),
  default_variant_index: z.coerce.number().int().min(0).optional(),
  is_active: z.boolean().optional(),
};
const createProductSchema = z.object({ id: text(120).optional(), ...productFields });
const updateProductSchema = z.object(productFields).partial();

const variantFields = {
  label: text(100).min(1, 'Label is required.'),
  sku: z.string().trim().toUpperCase().min(1, 'SKU is required.').max(60, 'SKU must be 60 characters or fewer.'),
  price: wholeRupees('Price must be a whole number above zero.').refine((n) => n > 0, 'Price must be above zero.'),
  old_price: optionalRupees.optional(),
  is_active: z.boolean().optional(),
};
const createVariantSchema = z.object({ ...variantFields, stock_qty: wholeRupees('Stock must be 0 or more.').optional() });
const updateVariantSchema = z.object(variantFields).partial();

const stockSchema = z
  .object({
    mode: z.enum(['set', 'adjust']),
    qty: z.preprocess((v) => (typeof v === 'string' ? Number(v) : v), z.number({ error: 'Enter a number.' }).int('Enter a whole number.')),
    reason: text(200).min(1, 'Give a reason for the stock change.'),
  })
  .refine((s) => s.mode === 'adjust' || s.qty >= 0, { message: 'Stock cannot be negative.', path: ['qty'] });

const bulkPriceSchema = z.object({
  rows: z
    .array(z.object({ sku: z.union([z.string(), z.number()]).transform(String), price: z.any(), old_price: z.any().optional() }))
    .min(1, 'No rows to import.')
    .max(2000),
});

const movementsQuery = z.object({ variant: objectId.optional() });

/* ── Bundles ────────────────────────────────────────── */
const bundleFields = {
  name: text(150).min(2, 'Bundle name is required.'),
  subtitle: text(200).optional(),
  price: wholeRupees('Price must be a whole number above zero.').refine((n) => n > 0, 'Price must be above zero.'),
  old_price: optionalRupees.optional(),
  tag: text(60).optional(),
  image_url: url.optional(),
  is_active: z.boolean().optional(),
  items: z
    .array(
      z.object({
        variant_id: z.union([objectId, z.literal(''), z.null()]).optional().transform((v) => v || null),
        qty: z.coerce.number().int().min(1).default(1),
        display_text: text(200).min(1, 'Every bundle item needs text.'),
      })
    )
    .max(30)
    .optional(),
};
const createBundleSchema = z.object(bundleFields);
const updateBundleSchema = z.object(bundleFields).partial();

/* ── Promo codes ────────────────────────────────────── */
const dateOrNull = z.preprocess((v) => (v === '' ? null : v), z.coerce.date().nullable()).optional();
const positiveIntOrNull = numberish.refine((v) => v === null || (Number.isInteger(v) && v >= 1), 'Must be a whole number of 1 or more').optional();
const promoFields = {
  type: z.enum(PROMO_TYPES),
  value: numberish.refine((v) => v !== null && Number.isInteger(v) && v > 0, 'Value must be above zero.'),
  min_subtotal: optionalRupees.optional().transform((v) => v ?? 0),
  max_discount: optionalRupees.optional(),
  starts_at: dateOrNull,
  ends_at: dateOrNull,
  usage_limit: positiveIntOrNull,
  per_customer_limit: positiveIntOrNull,
  is_active: z.boolean().optional(),
};
const percentOk = (p) => p.type !== 'percent' || p.value == null || p.value <= 90;
const createPromoSchema = z
  .object({ code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{3,20}$/, 'Code must be 3–20 letters or digits.'), ...promoFields })
  .refine(percentOk, { message: 'Percent off cannot be above 90.', path: ['value'] });
const updatePromoSchema = z.object(promoFields).partial();

/* ── Delivery areas ─────────────────────────────────── */
const createAreaSchema = z.object({
  city_id: objectId,
  name: text(100).min(2, 'Area name is required.'),
  delivery_fee_override: optionalRupees.optional(),
});
const updateAreaSchema = z.object({
  is_active: z.boolean().optional(),
  delivery_fee_override: optionalRupees.optional(),
  name: text(100).min(2).optional(),
});

/* ── Messages & settings ────────────────────────────── */
const listMessagesQuery = z.object({ status: z.enum(['new', 'handled']).optional(), topic: z.string().optional() });
const updateMessageSchema = z.object({ status: z.enum(['new', 'handled']) });
const updateSettingsSchema = z.record(z.string(), z.any());

module.exports = {
  loginSchema,
  changePasswordSchema,
  listOrdersQuery,
  orderStatusSchema,
  paymentSchema,
  statsQuery,
  createCategorySchema,
  updateCategorySchema,
  createProductSchema,
  updateProductSchema,
  createVariantSchema,
  updateVariantSchema,
  stockSchema,
  bulkPriceSchema,
  movementsQuery,
  createBundleSchema,
  updateBundleSchema,
  createPromoSchema,
  updatePromoSchema,
  createAreaSchema,
  updateAreaSchema,
  listMessagesQuery,
  updateMessageSchema,
  updateSettingsSchema,
};
