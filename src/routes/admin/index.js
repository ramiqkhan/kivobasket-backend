/**
 * Admin API — every route the dashboard (dashboard/m) calls.
 * All routes except /login need `Authorization: Bearer <token>`.
 */
const { Router } = require('express');
const validate = require('../../middlewares/validate');
const { requireAdmin } = require('../../middlewares/auth');
const { loginLimiter } = require('../../middlewares/rateLimit');
const { imageUpload } = require('../../middlewares/upload');
const v = require('../../validators/admin.validators');
const { idParam, slugParam } = require('../../validators/common');

const auth = require('../../controllers/admin/auth.controller');
const orders = require('../../controllers/admin/order.controller');
const { categories, products, variants, bundles, uploads } = require('../../controllers/admin/catalog.controller');
const { promoCodes, deliveryAreas, messages, settings } = require('../../controllers/admin/operations.controller');

const router = Router();

/* Auth */
router.post('/login', loginLimiter, validate({ body: v.loginSchema }), auth.login);
router.use(requireAdmin);
router.get('/me', auth.me);
router.patch('/me/password', validate({ body: v.changePasswordSchema }), auth.changePassword);

/* Overview */
router.get('/stats', validate({ query: v.statsQuery }), orders.stats);

/* Orders & payments */
router.get('/orders', validate({ query: v.listOrdersQuery }), orders.list);
router.get('/orders/:id', validate({ params: slugParam }), orders.get); // id or order number
router.get('/orders/:id/packing-slip', validate({ params: slugParam }), orders.packingSlip);
router.patch('/orders/:id/status', validate({ params: idParam, body: v.orderStatusSchema }), orders.changeStatus);
router.delete('/orders/:id', validate({ params: idParam }), orders.remove);
router.patch('/payments/:id', validate({ params: idParam, body: v.paymentSchema }), orders.updatePayment);

/* Products & variants */
router.get('/products', products.list);
router.post('/products', validate({ body: v.createProductSchema }), products.create);
router.get('/products/:id', validate({ params: slugParam }), products.get);
router.patch('/products/:id', validate({ params: slugParam, body: v.updateProductSchema }), products.update);
router.delete('/products/:id', validate({ params: slugParam }), products.remove); // permanent; hide with is_active
router.post('/products/:id/variants', validate({ params: slugParam, body: v.createVariantSchema }), products.addVariant);

router.get('/variants', variants.list);
router.post('/variants/bulk-price', validate({ body: v.bulkPriceSchema }), variants.bulkPrice);
router.patch('/variants/:id', validate({ params: idParam, body: v.updateVariantSchema }), variants.update);
router.delete('/variants/:id', validate({ params: idParam }), variants.remove);
router.patch('/variants/:id/stock', validate({ params: idParam, body: v.stockSchema }), variants.setStock);
router.get('/stock-movements', validate({ query: v.movementsQuery }), variants.movements);

/* Categories & bundles (bundle DELETE only deactivates; category DELETE is permanent) */
router.get('/categories', categories.list);
router.post('/categories', validate({ body: v.createCategorySchema }), categories.create);
router.patch('/categories/:id', validate({ params: slugParam, body: v.updateCategorySchema }), categories.update);
router.delete('/categories/:id', validate({ params: slugParam }), categories.remove); // permanent; refused while it has products

router.get('/bundles', bundles.list);
router.post('/bundles', validate({ body: v.createBundleSchema }), bundles.create);
router.patch('/bundles/:id', validate({ params: slugParam, body: v.updateBundleSchema }), bundles.update);
router.delete('/bundles/:id', validate({ params: slugParam }), bundles.remove);

/* Images -> Cloudinary */
router.post('/uploads', imageUpload.single('file'), uploads.create);

/* Promo codes */
router.get('/promo-codes', promoCodes.list);
router.post('/promo-codes', validate({ body: v.createPromoSchema }), promoCodes.create);
router.patch('/promo-codes/:id', validate({ params: idParam, body: v.updatePromoSchema }), promoCodes.update);

/* Delivery areas */
router.get('/delivery-areas', deliveryAreas.list);
router.post('/delivery-areas', validate({ body: v.createAreaSchema }), deliveryAreas.create);
router.patch('/delivery-areas/:id', validate({ params: idParam, body: v.updateAreaSchema }), deliveryAreas.update);

/* Contact messages */
router.get('/contact-messages', validate({ query: v.listMessagesQuery }), messages.list);
router.patch('/contact-messages/:id', validate({ params: idParam, body: v.updateMessageSchema }), messages.update);

/* Settings */
router.get('/settings', settings.get);
router.patch('/settings', validate({ body: v.updateSettingsSchema }), settings.update);

module.exports = router;
