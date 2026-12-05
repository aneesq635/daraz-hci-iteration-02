const dns = require('dns');
const mongoose = require('mongoose');

/**
 * Establishes a MongoDB Atlas connection via Mongoose using MONGODB_URI.
 * Exits cleanly with a descriptive message if the URI is missing or unreachable.
 */
async function connectDB() {
  const uri = (process.env.MONGODB_URI || '').trim();

  if (!uri) {
    console.error('MONGODB_URI is missing in .env. Please paste your MongoDB Atlas connection string and restart.');
    process.exit(1);
  }

  // Node's c-ares resolver defaults to 127.0.0.1 on some Windows networks, breaking mongodb+srv lookups.
  const dnsServers = dns.getServers();
  if (uri.startsWith('mongodb+srv://') && dnsServers.length === 1 && (dnsServers[0] === '127.0.0.1' || dnsServers[0] === '::1')) {
    dns.setServers(['8.8.8.8', '1.1.1.1']);
  }

  try {
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 10000
    });
    console.log(`Connected to MongoDB (${mongoose.connection.name})`);
  } catch (err) {
    console.error(`MongoDB connection failed: ${err.message}`);
    process.exit(1);
  }
}

module.exports = { connectDB };
