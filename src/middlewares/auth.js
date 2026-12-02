const jwt = require('jsonwebtoken');
const env = require('../config/env');
const ApiError = require('../utils/ApiError');
const { AdminUser } = require('../models');

function readBearer(req) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  return scheme === 'Bearer' && token ? token : null;
}

function verify(token) {
  try {
    return jwt.verify(token, env.jwtSecret);
  } catch {
    throw ApiError.unauthorized('Session expired or invalid, please log in again', 'INVALID_TOKEN');
  }
}

/** Requires a logged-in, active admin. Sets req.admin. Admins have full access. */
async function requireAdmin(req, _res, next) {
  const token = readBearer(req);
  if (!token) throw ApiError.unauthorized();

  const payload = verify(token);
  if (payload.typ !== 'admin') throw ApiError.unauthorized('Admin session required', 'INVALID_TOKEN');

  const admin = await AdminUser.findById(payload.sub);
  if (!admin || !admin.isActive) throw ApiError.unauthorized('Account disabled', 'ACCOUNT_DISABLED');

  req.admin = admin;
  next();
}

function signAdminToken(admin) {
  return jwt.sign({ sub: String(admin._id), typ: 'admin' }, env.jwtSecret, { expiresIn: env.jwtExpiresIn });
}

module.exports = { requireAdmin, signAdminToken };
