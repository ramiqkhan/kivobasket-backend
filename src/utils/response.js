/**
 * Sends the payload as-is (no envelope) — the shape the admin dashboard's
 * api/client.js expects. Errors are sent by the error middleware as { message, code, details }.
 */
function ok(res, data, status = 200) {
  return res.status(status).json(data);
}

module.exports = { ok };
