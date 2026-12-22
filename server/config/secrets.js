const crypto = require('crypto');
const mongoose = require('mongoose');

/**
 * Values that have been published in this repository's sample files. The
 * repository is public, so they must never protect the real site.
 */
const PUBLISHED = ['kdpm_super_secret_jwt_key_change_this_in_production', 'admin123'];

let signingKey = null;

/**
 * Pick the key that signs logins. JWT_SECRET is used if it is a real secret;
 * otherwise a random key is created once and kept in the database.
 * Must run before the server accepts requests.
 */
async function loadSigningKey() {
  const fromEnv = (process.env.JWT_SECRET || '').trim();
  if (fromEnv.length >= 32 && !PUBLISHED.includes(fromEnv)) {
    signingKey = fromEnv;
    return;
  }
  const doc = await mongoose.connection.collection('secrets').findOneAndUpdate(
    { _id: 'jwt' },
    { $setOnInsert: { value: crypto.randomBytes(48).toString('hex') } },
    { upsert: true, returnDocument: 'after', includeResultMetadata: false }
  );
  signingKey = doc.value;
  console.warn('⚠️  JWT_SECRET is missing, short or the public sample: using a private key kept in the database.');
}

function jwtSecret() {
  if (!signingKey) throw new Error('Signing key not loaded');
  return signingKey;
}

/** True if the admin password is missing or one anybody can read on GitHub. */
const adminPasswordIsUnsafe = () =>
  !process.env.ADMIN_PASSWORD || PUBLISHED.includes(process.env.ADMIN_PASSWORD.trim());

module.exports = { loadSigningKey, jwtSecret, adminPasswordIsUnsafe };
