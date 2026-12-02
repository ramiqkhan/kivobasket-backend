const { Schema, model } = require('mongoose');
const { toJSONPlugin } = require('./plugins');
const { CONTACT_TOPICS } = require('../utils/constants');

const contactMessageSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    phone: { type: String, required: true },
    topic: { type: String, enum: CONTACT_TOPICS, required: true },
    orderNumber: { type: String, default: null, uppercase: true, trim: true },
    order: { type: Schema.Types.ObjectId, ref: 'Order', default: null },
    message: { type: String, required: true, trim: true, maxlength: 3000 },
    status: { type: String, enum: ['new', 'handled'], default: 'new' },
    handledBy: { type: Schema.Types.ObjectId, ref: 'AdminUser', default: null },
    handledAt: { type: Date, default: null },
  },
  { timestamps: true }
);

contactMessageSchema.index({ status: 1, createdAt: -1 });
contactMessageSchema.index({ topic: 1 });
contactMessageSchema.plugin(toJSONPlugin);

module.exports = model('ContactMessage', contactMessageSchema);
