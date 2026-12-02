const { z } = require('zod');

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
const slug = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and dashes only');

/** Number from JSON or a form string; '' and null become null. */
const numberish = z.preprocess((v) => (v === '' || v === undefined ? null : typeof v === 'string' ? Number(v) : v), z.number().nullable());
const wholeRupees = (msg = 'Must be a whole number of rupees') => z.preprocess(
  (v) => (typeof v === 'string' && v.trim() !== '' ? Number(v) : v),
  z.number().int(msg).min(0, msg)
);
const optionalRupees = numberish.refine((v) => v === null || (Number.isInteger(v) && v >= 0), 'Must be a whole number of rupees');
const text = (max = 500) => z.string().trim().max(max);
const url = z.string().trim().max(2000);

const idParam = z.object({ id: objectId });
const slugParam = z.object({ id: z.string().trim().min(1).max(120) });

module.exports = { z, objectId, slug, numberish, wholeRupees, optionalRupees, text, url, idParam, slugParam };
