const { AdminUser } = require('../models');
const ApiError = require('../utils/ApiError');
const { signAdminToken } = require('../middlewares/auth');
const S = require('../serializers');

/** POST /admin/login -> { token, user } */
async function login(email, password) {
  const admin = await AdminUser.findOne({ email }).select('+passwordHash');
  // Same error for unknown email and wrong password
  if (!admin || !admin.isActive || !(await admin.comparePassword(password))) {
    throw ApiError.unauthorized('Wrong email or password.', 'INVALID_CREDENTIALS');
  }
  admin.lastLoginAt = new Date();
  await admin.save();
  return { token: signAdminToken(admin), user: S.adminUser(admin) };
}

async function changePassword(adminId, currentPassword, newPassword) {
  const admin = await AdminUser.findById(adminId).select('+passwordHash');
  if (!(await admin.comparePassword(currentPassword))) throw ApiError.badRequest('Current password is incorrect.');
  await admin.setPassword(newPassword);
  await admin.save();
}

module.exports = { login, changePassword };
