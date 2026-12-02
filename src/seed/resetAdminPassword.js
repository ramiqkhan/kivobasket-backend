/**
 * Sets the admin's password to SEED_ADMIN_PASSWORD from .env (creates the admin if missing).
 *
 *   npm run admin:reset-password
 *
 * Use it after changing SEED_ADMIN_PASSWORD, or if the password is forgotten.
 */
const env = require('../config/env');
const { connectDB, disconnectDB } = require('../config/db');
const { AdminUser } = require('../models');

async function main() {
  const { name, email, password } = env.seedAdmin;
  if (!email || !password) throw new Error('Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD in .env');
  if (password.length < 8) throw new Error('SEED_ADMIN_PASSWORD must be at least 8 characters');

  await connectDB();
  let admin = await AdminUser.findOne({ email: email.toLowerCase() });
  const created = !admin;
  if (!admin) admin = new AdminUser({ name, email });
  await admin.setPassword(password);
  admin.isActive = true;
  await admin.save();
  console.log(`${created ? 'Created' : 'Updated'} ${email}: password set from SEED_ADMIN_PASSWORD.`);
}

main()
  .catch((err) => {
    console.error('Failed:', err.message);
    process.exitCode = 1;
  })
  .finally(() => disconnectDB());
