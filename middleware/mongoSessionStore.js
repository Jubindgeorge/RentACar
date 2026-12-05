const session = require('express-session');
const mongoose = require('mongoose');

class MongoSessionStore extends session.Store {
  constructor(options = {}) {
    super();
    this.collectionName = options.collectionName || 'sessions';
    this.indexReady = null;
  }

  collection() {
    if (!mongoose.connection.readyState || !mongoose.connection.db) {
      throw new Error('MongoDB must be connected before session storage is used.');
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
    let collection;
    try { collection = this.collection(); } catch (error) { return callback(error); }
    this.ensureIndex(collection).then(() => collection.findOne({ _id: sid, expiresAt: { $gt: new Date() } }))
      .then(record => callback(null, record ? record.session : null))
      .catch(callback);
  }

  set(sid, sess, callback = () => {}) {
    let collection;
    try { collection = this.collection(); } catch (error) { return callback(error); }
    const expiresAt = sess.cookie && sess.cookie.expires
      ? new Date(sess.cookie.expires)
      : new Date(Date.now() + Number(sess.cookie && sess.cookie.maxAge || 86400000));
    this.ensureIndex(collection).then(() => collection.updateOne(
      { _id: sid },
      { $set: { session: sess, expiresAt } },
      { upsert: true }
    )).then(() => callback()).catch(callback);
  }

  touch(sid, sess, callback = () => {}) {
    let collection;
    try { collection = this.collection(); } catch (error) { return callback(error); }
    const expiresAt = sess.cookie && sess.cookie.expires
      ? new Date(sess.cookie.expires)
      : new Date(Date.now() + Number(sess.cookie && sess.cookie.maxAge || 86400000));
    collection.updateOne({ _id: sid }, { $set: { session: sess, expiresAt } }).then(() => callback()).catch(callback);
  }

  destroy(sid, callback = () => {}) {
    let collection;
    try { collection = this.collection(); } catch (error) { return callback(error); }
    collection.deleteOne({ _id: sid }).then(() => callback()).catch(callback);
  }
}

module.exports = MongoSessionStore;
