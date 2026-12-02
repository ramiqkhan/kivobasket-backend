const { Setting } = require('../models');
const ApiError = require('../utils/ApiError');

/**
 * Every setting the admin can change, with its default and type.
 * Keys match the dashboard's Settings screen. One source of truth for contact details.
 */
const DEFINITIONS = {
  // Delivery
  delivery_fee: { default: 149, type: 'int' },
  free_delivery_threshold: { default: 2500, type: 'int' },
  // false = free delivery judged on the subtotal before the promo discount (current storefront behaviour)
  free_delivery_after_discount: { default: false, type: 'boolean' },
  low_stock_threshold: { default: 10, type: 'int' },
  store_hours: { default: '8:00 AM – 12:00 AM daily', type: 'string' },

  // Payment accounts shown at checkout
  merchant_wallet_number: { default: '0300-8205486', type: 'string' },
  merchant_wallet_title: { default: 'Kivo Basket', type: 'string' },
  bank_name: { default: '', type: 'string' },
  bank_account_title: { default: '', type: 'string' },
  bank_iban: { default: '', type: 'string' },
  raast_id: { default: '', type: 'string' },

  // Contact details
  helpline_phone: { default: '0300-8205486', type: 'string' },
  whatsapp_number: { default: '0300-8205486', type: 'string' },
  landline_phone: { default: '021-3584-5486', type: 'string' },
  hub_address: { default: '', type: 'string' },
};

const CACHE_MS = 30 * 1000;
let cache = null;
let cacheAt = 0;

const label = (key) => key.replaceAll('_', ' ');

function coerce(key, value) {
  const def = DEFINITIONS[key];
  switch (def.type) {
    case 'int': {
      // Form inputs send numbers as strings
      const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
      if (!Number.isInteger(n) || n < 0) throw ApiError.badRequest(`${label(key)} must be a whole number of 0 or more`);
      return n;
    }
    case 'boolean':
      if (typeof value !== 'boolean') throw ApiError.badRequest(`${label(key)} must be true or false`);
      return value;
    default:
      if (value === null || value === undefined) return '';
      if (typeof value !== 'string') throw ApiError.badRequest(`${label(key)} must be text`);
      return value.trim().slice(0, 500);
  }
}

/** All settings as a flat { key: value } object (defaults filled in). */
async function getAll() {
  if (cache && Date.now() - cacheAt < CACHE_MS) return cache;

  const rows = await Setting.find({ key: { $in: Object.keys(DEFINITIONS) } }).lean();
  const stored = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  cache = Object.fromEntries(
    Object.entries(DEFINITIONS).map(([key, def]) => [key, key in stored ? stored[key] : def.default])
  );
  cacheAt = Date.now();
  return cache;
}

/** PATCH /admin/settings — unknown keys are ignored, known keys are validated. */
async function update(changes, admin) {
  const ops = Object.entries(changes)
    .filter(([key]) => DEFINITIONS[key])
    .map(([key, raw]) => ({
      updateOne: {
        filter: { key },
        update: { $set: { value: coerce(key, raw), updatedBy: admin?._id ?? null } },
        upsert: true,
      },
    }));
  if (ops.length) await Setting.bulkWrite(ops);
  invalidate();
  return getAll();
}

/** Writes defaults for any setting not yet in the database (used by the seed). */
async function ensureDefaults() {
  const ops = Object.entries(DEFINITIONS).map(([key, def]) => ({
    updateOne: { filter: { key }, update: { $setOnInsert: { key, value: def.default } }, upsert: true },
  }));
  await Setting.bulkWrite(ops);
  invalidate();
}

function invalidate() {
  cache = null;
}

module.exports = { DEFINITIONS, getAll, update, ensureDefaults, invalidate };
