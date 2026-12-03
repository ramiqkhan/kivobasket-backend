const orderService = require('../../services/order.service');
const paymentService = require('../../services/payment.service');
const statsService = require('../../services/stats.service');
const { ok } = require('../../utils/response');

module.exports = {
  list: async (req, res) => ok(res, await orderService.list(req.query)),
  get: async (req, res) => ok(res, await orderService.get(req.params.id)),
  changeStatus: async (req, res) => ok(res, await orderService.changeStatus(req.params.id, req.body, req.admin)),
  remove: async (req, res) => ok(res, await orderService.remove(req.params.id)),
  packingSlip: async (req, res) => res.type('html').send(await orderService.packingSlipHtml(req.params.id)),
  updatePayment: async (req, res) => ok(res, await paymentService.updateStatus(req.params.id, req.body, req.admin)),
  stats: async (req, res) => ok(res, await statsService.getStats(req.query)),
};
