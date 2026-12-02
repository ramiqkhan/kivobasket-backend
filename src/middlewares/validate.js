/**
 * Validates req.body / req.query / req.params against zod schemas and replaces them
 * with the parsed (coerced, trimmed, defaulted) values.
 *
 *   router.post('/', validate({ body: createOrderSchema }), controller.create)
 */
function validate(schemas) {
  return (req, _res, next) => {
    for (const part of ['params', 'query', 'body']) {
      if (!schemas[part]) continue;
      const parsed = schemas[part].parse(req[part] ?? {}); // ZodError -> error middleware
      // Express 5 exposes req.query as a getter, so shadow it on the instance.
      Object.defineProperty(req, part, { value: parsed, writable: true, configurable: true, enumerable: true });
    }
    next();
  };
}

module.exports = validate;
