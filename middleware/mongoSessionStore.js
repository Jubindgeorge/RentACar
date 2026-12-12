const session = require('express-session');
const mongoose = require('mongoose');
const connectDB = require('../config/config');

class MongoSessionStore extends session.Store {
  constructor(options = {}) {
    super();
    this.collectionName = options.collectionName || 'sessions';
    this.indexReady = null;
  }

  async collection() {
    // Do not assume the request-level readiness middleware has already run.
    // Session reads/writes can be invoked during cold starts and after a
    // transient MongoDB disconnect, so the store itself must await readiness.
    await connectDB();
    if (!mongoose.connection.db) {
      throw new Error('MongoDB session storage is unavailable after connection.');
    }
    return mongoose.connection.db.collection(this.collectionName);
  }

  ensureIndex(collection) {
    if (!this.indexReady) this.indexReady = collection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }).catch(error => {
      this.indexReady = null;
      throw error;
    });
    return this.indexReady;
  }

  get(sid, callback) {
    this.collection()
      .then(collection => this.ensureIndex(collection).then(() => collection.findOne({ _id: sid, expiresAt: { $gt: new Date() } })))
      .then(record => callback(null, record ? record.session : null))
      .catch(callback);
  }

  set(sid, sess, callback = () => {}) {
    const expiresAt = sess.cookie && sess.cookie.expires
      ? new Date(sess.cookie.expires)
      : new Date(Date.now() + Number(sess.cookie && sess.cookie.maxAge || 86400000));
    this.collection()
      .then(collection => this.ensureIndex(collection).then(() => collection.updateOne(
        { _id: sid },
        { $set: { session: sess, expiresAt } },
        { upsert: true }
      )))
      .then(() => callback())
      .catch(callback);
  }

  touch(sid, sess, callback = () => {}) {
    const expiresAt = sess.cookie && sess.cookie.expires
      ? new Date(sess.cookie.expires)
      : new Date(Date.now() + Number(sess.cookie && sess.cookie.maxAge || 86400000));
    this.collection()
      .then(collection => collection.updateOne({ _id: sid }, { $set: { session: sess, expiresAt } }))
      .then(() => callback())
      .catch(callback);
  }

  destroy(sid, callback = () => {}) {
    this.collection()
      .then(collection => collection.deleteOne({ _id: sid }))
      .then(() => callback())
      .catch(callback);
  }
}

module.exports = MongoSessionStore;
