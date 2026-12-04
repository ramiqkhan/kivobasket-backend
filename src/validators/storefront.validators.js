const { z, objectId } = require('./common');
const { normalizePkPhone } = require('../utils/phone');
const { DELIVERY_SLOTS, RIDER_INSTRUCTIONS, PAYMENT_METHODS, CONTACT_TOPICS } = require('../utils/constants');

/** Accepts 03XXXXXXXXX, 0300-1234567, +923XXXXXXXXX…; stores 03XXXXXXXXX. */
const pkPhone = (what = 'mobile number') =>
  z.string({ error: `Enter your ${what}.` }).trim().transform((v, ctx) => {
    const n = normalizePkPhone(v);
    if (!n) {
      ctx.addIssue({ code: 'custom', message: `Enter a valid Pakistani ${what}, e.g. 0300-1234567.` });
      return z.NEVER;
    }
    return n;
  });

const cartItem = z
  .object({
    variantId: objectId.optional(),
    bundleId: z.string().trim().min(1).max(120).optional(),
    qty: z.number().int().min(1).max(50),
    unitPrice: z.number().int().min(0).optional(), // price the customer saw; a mismatch is reported
  })
  .refine((i) => Boolean(i.variantId) !== Boolean(i.bundleId), { message: 'Each item needs a variantId or a bundleId.' });

const promoCheckSchema = z.object({
  code: z.string().trim().toUpperCase().min(1, 'Enter a promo code.').max(40),
  subtotal: z.number().int().min(0),
});

const orderSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Enter your full name.').max(100),
    phone: pkPhone(),
    areaId: objectId,
    address: z.string().trim().min(5, 'Enter your complete address.').max(300),
    landmark: z.string().trim().max(150).optional().default(''),
    deliverySlot: z.enum(DELIVERY_SLOTS),
    riderInstruction: z.enum(RIDER_INSTRUCTIONS).default(RIDER_INSTRUCTIONS[0]),
    deliveryNote: z.string().trim().max(500).optional().default(''),
    paymentMethod: z.enum(PAYMENT_METHODS),
    walletNumber: z.string().trim().max(20).optional(),
    transactionRef: z.string().trim().max(64).optional(),
    items: z.array(cartItem).min(1, 'Your basket is empty.').max(50),
    promoCode: z.string().trim().toUpperCase().max(40).optional().nullable(),
    idempotencyKey: z.string().trim().min(8).max(100).optional(),
  })
  .superRefine((o, ctx) => {
    if (o.paymentMethod === 'wallet') {
      if (!normalizePkPhone(o.walletNumber || '')) ctx.addIssue({ code: 'custom', path: ['walletNumber'], message: 'Enter your JazzCash / EasyPaisa number, e.g. 0300-1234567.' });
      else o.walletNumber = normalizePkPhone(o.walletNumber);
    }
    if (o.paymentMethod !== 'cod' && !(o.transactionRef && o.transactionRef.length >= 4)) {
      ctx.addIssue({ code: 'custom', path: ['transactionRef'], message: 'Enter the transaction ID / reference of your payment.' });
    }
  });

const trackParams = z.object({ orderNumber: z.string().trim().toUpperCase().regex(/^KVO-\d{6,}$/, 'Enter an order number like KVO-100001.') });
const trackQuery = z.object({ phone: pkPhone() });

const contactSchema = z.object({
  name: z.string().trim().min(2, 'Enter your name.').max(100),
  phone: pkPhone(),
  topic: z.enum(CONTACT_TOPICS),
  orderNumber: z.string().trim().toUpperCase().max(20).optional().nullable().transform((v) => v || null),
  message: z.string().trim().min(5, 'Write a short message.').max(3000),
});

module.exports = { promoCheckSchema, orderSchema, trackParams, trackQuery, contactSchema };
