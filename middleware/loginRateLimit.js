const crypto = require('crypto');
const mongoose = require('mongoose');

const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 10;

module.exports = function loginRateLimit(req, res, next) {
  // Authentication routes depend on MongoDB for both account lookup and the
  // shared rate-limit bucket. Return a controlled readiness response instead
  // of dereferencing connection.db while the initial connection is pending.
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
    return res.status(503).json({ error: 'Authentication service is temporarily unavailable. Please try again shortly.' });
  }

  const email = String(req.body.email || req.body.Email || '').trim().toLowerCase();
  const ip = String(req.ip || 'unknown');
  const bucket = Math.floor(Date.now() / WINDOW_MS);
  const key = crypto.createHash('sha256').update(ip + '|' + email + '|' + bucket).digest('hex');
  const collection = mongoose.connection.db.collection('login_attempts');
  collection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }).then(() =>
    collection.findOneAndUpdate(
      { _id: key },
      { $inc: { attempts: 1 }, $setOnInsert: { expiresAt: new Date((bucket + 1) * WINDOW_MS) } },
      { upsert: true, returnDocument: 'after' }
    )
  ).then(result => {
    const record = result && result.value ? result.value : result;
    if (record && record.attempts > MAX_ATTEMPTS) return res.status(429).json({ error: 'Too many sign-in attempts. Please wait 15 minutes and try again.' });
    next();
  }).catch(next);
};
