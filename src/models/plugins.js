/**
 * Shared schema plugin: JSON output uses `id` instead of `_id` and hides `__v`,
 * so API responses look like the frontend's existing objects.
 */
function toJSONPlugin(schema) {
  const transform = (_doc, ret) => {
    if (ret._id !== undefined) {
      ret.id = ret._id;
      delete ret._id;
    }
    delete ret.__v;
    return ret;
  };
  schema.set('toJSON', { virtuals: true, transform });
  schema.set('toObject', { virtuals: true, transform });
}

/** Mongoose validator: whole-rupee integer amounts. */
const wholeRupees = {
  validator: (v) => v === null || v === undefined || Number.isInteger(v),
  message: '{PATH} must be a whole number of rupees',
};

module.exports = { toJSONPlugin, wholeRupees };
