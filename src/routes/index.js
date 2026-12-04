const { Router } = require('express');
const mongoose = require('mongoose');

const router = Router();

router.get('/health', (_req, res) => {
  res.json({ status: 'ok', db: mongoose.connection.readyState === 1 ? 'up' : 'down', time: new Date() });
});

router.use('/admin', require('./admin'));
router.use('/', require('./public/storefront.routes')); // storefront: catalog, promo, orders, tracking, contact

module.exports = router;
