const { Schema, model } = require('mongoose');
const { toJSONPlugin } = require('./plugins');

const citySchema = new Schema(
  {
    name: { type: String, required: true, unique: true, trim: true },
    sortOrder: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

citySchema.plugin(toJSONPlugin);

module.exports = model('City', citySchema);
