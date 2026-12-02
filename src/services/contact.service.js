const { ContactMessage } = require('../models');
const ApiError = require('../utils/ApiError');
const S = require('../serializers');

/** GET /admin/contact-messages?status=&topic= — unhandled first, newest first. */
async function list(query = {}) {
  const filter = {};
  if (query.status) filter.status = query.status;
  if (query.topic) filter.topic = query.topic;
  const items = await ContactMessage.find(filter)
    .sort({ status: -1, createdAt: -1 }) // 'new' > 'handled' alphabetically, so -1 puts new first
    .limit(500)
    .populate('handledBy', 'name')
    .lean();
  return items.map(S.message);
}

/** PATCH /admin/contact-messages/:id { status: 'new' | 'handled' } */
async function updateStatus(id, status, admin) {
  const set = status === 'handled' ? { status, handledBy: admin._id, handledAt: new Date() } : { status, handledBy: null, handledAt: null };
  const msg = await ContactMessage.findByIdAndUpdate(id, { $set: set }, { returnDocument: 'after' }).populate('handledBy', 'name');
  if (!msg) throw ApiError.notFound('Message not found.');
  return S.message(msg);
}

module.exports = { list, updateStatus };
