const dns = require('dns');
const mongoose = require('mongoose');
const env = require('./env');

mongoose.set('strictQuery', true);

async function connectDB() {
  // Some Windows networks give Node an unusable DNS server (127.0.0.1), which breaks
  // the SRV lookup behind mongodb+srv:// URIs. DNS_SERVERS overrides it.
  if (env.dnsServers.length) dns.setServers(env.dnsServers);

  await mongoose.connect(env.mongoUri, { autoIndex: !env.isProd });
  console.log(`[db] connected to ${mongoose.connection.name}`);

  mongoose.connection.on('error', (err) => console.error('[db] error', err));
  mongoose.connection.on('disconnected', () => console.warn('[db] disconnected'));
}

async function disconnectDB() {
  await mongoose.disconnect();
}

module.exports = { connectDB, disconnectDB };
