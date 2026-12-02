const { Router } = require('express');
const mongoose = require('mongoose');

const router = Router();

router.get('/health', (_req, res) => {
  res.json({ status: 'ok', db: mongoose.connection.readyState === 1 ? 'up' : 'down', time: new Date() });
});

router.use('/admin', require('./admin'));

module.exports = router;
