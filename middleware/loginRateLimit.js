const crypto = require('crypto');
const mongoose = require('mongoose');

const WINDOW_MS = 15 * 60 * 1000;
const MAX_PAIR_ATTEMPTS = 10;
const MAX_EMAIL_ATTEMPTS = 30;
const MAX_IP_ATTEMPTS = 50;
let indexedDatabase = null;
let indexPromise = null;

function hashBucket(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function ensureExpiryIndex(collection, database) {
  if (indexedDatabase !== database) {
    indexedDatabase = database;
    indexPromise = collection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }).catch(error => {
      indexedDatabase = null;
      indexPromise = null;
      throw error;
    });
  }
  return indexPromise;
}

module.exports = function loginRateLimit(req, res, next) {
  // Authentication routes depend on MongoDB for both account lookup and the
  // shared rate-limit buckets. Fail closed with a controlled readiness response.
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
    return res.status(503).json({ error: 'Authentication service is temporarily unavailable. Please try again shortly.' });
  }

  const email = String(req.body.email || req.body.Email || '').trim().toLowerCase();
  const ip = String(req.ip || 'unknown');
  const bucket = Math.floor(Date.now() / WINDOW_MS);
  const expiresAt = new Date((bucket + 1) * WINDOW_MS);
  const collection = mongoose.connection.db.collection('login_attempts');
  const buckets = [
    { key: hashBucket('pair|' + ip + '|' + email + '|' + bucket), max: MAX_PAIR_ATTEMPTS }
  ];
  if (email) buckets.push({ key: hashBucket('email|' + email + '|' + bucket), max: MAX_EMAIL_ATTEMPTS });
  buckets.push({ key: hashBucket('ip|' + ip + '|' + bucket), max: MAX_IP_ATTEMPTS });

  ensureExpiryIndex(collection, mongoose.connection.db).then(() => Promise.all(
    buckets.map(item => collection.findOneAndUpdate(
      { _id: item.key },
      { $inc: { attempts: 1 }, $setOnInsert: { expiresAt } },
      { upsert: true, returnDocument: 'after' }
    ))
  )).then(records => {
    const exceeded = records.some((record, index) => {
      const value = record && record.value ? record.value : record;
      return value && value.attempts > buckets[index].max;
    });
    if (exceeded) return res.status(429).json({ error: 'Too many authentication attempts. Please wait 15 minutes and try again.' });
    return next();
  }).catch(next);
};
