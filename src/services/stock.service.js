const { Variant, StockMovement } = require('../models');
const ApiError = require('../utils/ApiError');
const S = require('../serializers');

/** Puts stock back when an order is cancelled. `needs` is Map(variantId -> qty). */
async function release(needs, { orderId = null, orderNumber = '', by = null } = {}) {
  const movements = [];
  for (const [variantId, qty] of needs) {
    const updated = await Variant.findOneAndUpdate({ _id: variantId }, { $inc: { stockQty: qty } }, { returnDocument: 'after' });
    if (updated) {
      movements.push({
        variant: updated._id,
        sku: updated.sku,
        change: qty,
        before: updated.stockQty - qty,
        after: updated.stockQty,
        reason: `Restock: ${orderNumber} cancelled`,
        order: orderId,
        by,
      });
    }
  }
  if (movements.length) await StockMovement.insertMany(movements);
}

/**
 * PATCH /admin/variants/:id/stock { mode: 'set' | 'adjust', qty, reason }
 * 'set' = absolute count, 'adjust' = +/- delta. Every change is logged.
 */
async function adjust(variantId, { mode, qty, reason }, admin) {
  const variant = await Variant.findById(variantId);
  if (!variant) throw ApiError.notFound('Variant not found.');

  const before = variant.stockQty;
  const delta = mode === 'set' ? qty - before : qty;
  if (before + delta < 0) throw ApiError.badRequest(`Only ${before} in stock; cannot remove ${-delta}.`);

  // Conditional on the count we read, so two simultaneous edits can't both apply
  const updated = await Variant.findOneAndUpdate(
    { _id: variantId, stockQty: before },
    { $inc: { stockQty: delta } },
    { returnDocument: 'after' }
  );
  if (!updated) throw ApiError.conflict('Stock changed while you were editing. Refresh and try again.');

  if (delta !== 0) {
    await StockMovement.create({
      variant: updated._id,
      sku: updated.sku,
      change: delta,
      before,
      after: updated.stockQty,
      reason,
      by: admin?._id ?? null,
    });
  }
  return S.variant(updated);
}

/** GET /admin/stock-movements?variant= — latest 60 changes. */
async function listMovements({ variant } = {}) {
  const filter = variant ? { variant } : {};
  const rows = await StockMovement.find(filter).sort({ createdAt: -1 }).limit(60).populate('by', 'name').lean();
  return rows.map(S.stockMovement);
}

/** Logs the opening stock of a newly created variant. */
async function logOpening(variant, admin) {
  if (!variant.stockQty) return;
  await StockMovement.create({
    variant: variant._id,
    sku: variant.sku,
    change: variant.stockQty,
    before: 0,
    after: variant.stockQty,
    reason: 'Opening stock',
    by: admin?._id ?? null,
  });
}

module.exports = { release, adjust, listMovements, logOpening };
