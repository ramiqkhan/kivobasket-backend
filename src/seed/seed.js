/**
 * One-time setup for a new database. Adds only what the business needs before day one:
 *   - cities and the Karachi delivery areas (src/seed/locations.json)
 *   - default settings (delivery fee, payment accounts, contact details)
 *   - the admin account from SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD
 *
 * Products, categories, bundles and promo codes are created in the dashboard.
 *
 *   npm run seed     -> safe to re-run: never overwrites areas or settings you changed
 */
const env = require('../config/env');
const { connectDB, disconnectDB } = require('../config/db');
const models = require('../models');
const { City, DeliveryArea, AdminUser } = models;
const settingsService = require('../services/settings.service');
const { deliveryAreas } = require('./locations.json');

// Only Karachi has areas today; the others exist but stay off until confirmed
const CITIES = [
  { name: 'Karachi', isActive: true },
  { name: 'Lahore', isActive: false },
  { name: 'Islamabad', isActive: false },
  { name: 'Rawalpindi', isActive: false },
];

async function seedLocations() {
  const cityIds = {};
  for (const [idx, c] of CITIES.entries()) {
    const city = await City.findOneAndUpdate(
      { name: c.name },
      { $setOnInsert: { name: c.name, isActive: c.isActive, sortOrder: idx } },
      { upsert: true, returnDocument: 'after' }
    );
    cityIds[c.name] = city._id;
  }

  // Stored as "City — Area" strings
  const rows = deliveryAreas
    .map((label) => label.split('—').map((s) => s.trim()))
    .filter(([city, name]) => city && name && cityIds[city]);

  await DeliveryArea.bulkWrite(
    rows.map(([city, name], idx) => ({
      updateOne: {
        filter: { city: cityIds[city], name },
        update: { $setOnInsert: { isActive: true, deliveryFeeOverride: null, sortOrder: idx } },
        upsert: true,
      },
    }))
  );
  console.log(`  cities: ${CITIES.length}, delivery areas: ${rows.length}`);
}

async function seedAdmin() {
  const { name, email, password } = env.seedAdmin;
  if (!email || !password) {
    console.log('  admin: skipped (set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD)');
    return;
  }
  if (await AdminUser.exists({ email: email.toLowerCase() })) {
    console.log(`  admin: ${email} already exists (use npm run admin:reset-password to change its password)`);
    return;
  }
  const admin = new AdminUser({ name, email });
  await admin.setPassword(password);
  await admin.save();
  console.log(`  admin: created ${email}`);
}

async function main() {
  await connectDB();
  console.log('Seeding…');
  await seedLocations();
  await settingsService.ensureDefaults();
  console.log('  settings: defaults ensured');
  await seedAdmin();

  // Build indexes declared in the schemas (autoIndex is off in production)
  await Promise.all(Object.values(models).map((M) => M.syncIndexes()));
  console.log('  indexes: synced');
  console.log('Done.');
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exitCode = 1;
  })
  .finally(() => disconnectDB());
