const categoryService = require('../../services/category.service');
const productService = require('../../services/product.service');
const bundleService = require('../../services/bundle.service');
const stockService = require('../../services/stock.service');
const uploadService = require('../../services/upload.service');
const ApiError = require('../../utils/ApiError');
const { ok } = require('../../utils/response');

const categories = {
  list: async (_req, res) => ok(res, await categoryService.list()),
  create: async (req, res) => ok(res, await categoryService.create(req.body), 201),
  update: async (req, res) => ok(res, await categoryService.update(req.params.id, req.body)),
  remove: async (req, res) => ok(res, await categoryService.deactivate(req.params.id)),
};

const products = {
  list: async (req, res) => ok(res, await productService.list(req.query)),
  get: async (req, res) => ok(res, await productService.get(req.params.id)),
  create: async (req, res) => ok(res, await productService.create(req.body), 201),
  update: async (req, res) => ok(res, await productService.update(req.params.id, req.body)),
  remove: async (req, res) => ok(res, await productService.deactivate(req.params.id)),
  addVariant: async (req, res) => ok(res, await productService.createVariant(req.params.id, req.body, req.admin), 201),
};

const variants = {
  list: async (_req, res) => ok(res, await productService.listVariants()),
  update: async (req, res) => ok(res, await productService.updateVariant(req.params.id, req.body)),
  remove: async (req, res) => ok(res, await productService.deactivateVariant(req.params.id)),
  setStock: async (req, res) => ok(res, await stockService.adjust(req.params.id, req.body, req.admin)),
  movements: async (req, res) => ok(res, await stockService.listMovements(req.query)),
  bulkPrice: async (req, res) => ok(res, await productService.bulkUpdatePrices(req.body.rows)),
};

const bundles = {
  list: async (_req, res) => ok(res, await bundleService.list()),
  create: async (req, res) => ok(res, await bundleService.create(req.body), 201),
  update: async (req, res) => ok(res, await bundleService.update(req.params.id, req.body)),
  remove: async (req, res) => ok(res, await bundleService.deactivate(req.params.id)),
};

/** POST /admin/uploads — multipart field "file"; optional ?folder=products|categories|bundles -> { url } */
const uploads = {
  create: async (req, res) => {
    if (!req.file) throw ApiError.badRequest('No file sent.');
    ok(res, await uploadService.uploadBuffer(req.file.buffer, { folder: req.query.folder }), 201);
  },
};

module.exports = { categories, products, variants, bundles, uploads };
