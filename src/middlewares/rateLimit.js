const { rateLimit } = require('express-rate-limit');

const make = (windowMs, limit, message) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, res) => res.status(429).json({ message, code: 'RATE_LIMITED' }),
  });

module.exports = {
  apiLimiter: make(60 * 1000, 600, 'Too many requests, please slow down.'),
  loginLimiter: make(15 * 60 * 1000, 10, 'Too many login attempts, please wait a few minutes.'),
  // Storefront: stop bots flooding orders and the contact form
  orderLimiter: make(10 * 60 * 1000, 10, 'Too many orders from this device. Please try again in a few minutes.'),
  contactLimiter: make(10 * 60 * 1000, 5, 'Too many messages. Please try again later or WhatsApp us.'),
  trackLimiter: make(60 * 1000, 30, 'Too many lookups. Please wait a moment.'),
};
