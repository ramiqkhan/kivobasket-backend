/** Public routes used by the storefront (frontend/Kivo-Basket-). No login. */
const { Router } = require('express');
const validate = require('../../middlewares/validate');
const { orderLimiter, contactLimiter, trackLimiter } = require('../../middlewares/rateLimit');
const v = require('../../validators/storefront.validators');
const c = require('../../controllers/public/storefront.controller');

const router = Router();

router.get('/catalog', c.catalog);
router.post('/promo/validate', validate({ body: v.promoCheckSchema }), c.checkPromo);
router.post('/orders', orderLimiter, validate({ body: v.orderSchema }), c.createOrder);
router.get('/orders/:orderNumber', trackLimiter, validate({ params: v.trackParams, query: v.trackQuery }), c.trackOrder);
router.post('/contact-messages', contactLimiter, validate({ body: v.contactSchema }), c.contact);

module.exports = router;
