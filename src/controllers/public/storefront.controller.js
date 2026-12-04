const storefront = require('../../services/storefront.service');
const { ok } = require('../../utils/response');

module.exports = {
  catalog: async (_req, res) => {
    res.set('Cache-Control', 'no-cache'); // always fresh prices and stock
    ok(res, await storefront.getCatalog());
  },
  checkPromo: async (req, res) => ok(res, await storefront.checkPromo(req.body.code, req.body.subtotal)),
  createOrder: async (req, res) => ok(res, await storefront.createOrder(req.body), 201),
  trackOrder: async (req, res) => {
    res.set('Cache-Control', 'no-store');
    ok(res, await storefront.trackOrder(req.params.orderNumber, req.query.phone));
  },
  contact: async (req, res) => ok(res, await storefront.createContactMessage(req.body), 201),
};
