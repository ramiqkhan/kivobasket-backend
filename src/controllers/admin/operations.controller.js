const promoService = require('../../services/promo.service');
const areaService = require('../../services/deliveryArea.service');
const contactService = require('../../services/contact.service');
const settingsService = require('../../services/settings.service');
const { ok } = require('../../utils/response');

const promoCodes = {
  list: async (_req, res) => ok(res, await promoService.list()),
  create: async (req, res) => ok(res, await promoService.create(req.body), 201),
  update: async (req, res) => ok(res, await promoService.update(req.params.id, req.body)),
};

const deliveryAreas = {
  list: async (_req, res) => ok(res, await areaService.list()),
  create: async (req, res) => ok(res, await areaService.create(req.body), 201),
  update: async (req, res) => ok(res, await areaService.update(req.params.id, req.body)),
};

const messages = {
  list: async (req, res) => ok(res, await contactService.list(req.query)),
  update: async (req, res) => ok(res, await contactService.updateStatus(req.params.id, req.body.status, req.admin)),
};

const settings = {
  get: async (_req, res) => ok(res, await settingsService.getAll()),
  update: async (req, res) => ok(res, await settingsService.update(req.body, req.admin)),
};

module.exports = { promoCodes, deliveryAreas, messages, settings };
