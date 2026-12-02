const { Schema, model } = require('mongoose');
const { toJSONPlugin } = require('./plugins');

/** Key/value store for things the admin can change without a deploy. */
const settingSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, trim: true },
    value: { type: Schema.Types.Mixed, default: null },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'AdminUser', default: null },
  },
  { timestamps: true }
);

settingSchema.plugin(toJSONPlugin);

module.exports = model('Setting', settingSchema);
