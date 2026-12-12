const mongoose = require("mongoose");

/**
 * Keep database credentials out of source control.
 * Configure MONGODB_URI in the deployment environment.
 */
const url = process.env.MONGODB_URI;
let connectionPromise = null;

const connectDB = async () => {
  if (!url) {
    throw new Error(
      "MONGODB_URI is not configured. Add it to the local or deployment environment before starting the app."
    );
  }

  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  // Reuse one in-flight connection attempt per warm serverless instance.
  // Clear a rejected promise so a later request can retry after transient outages.
  if (!connectionPromise) {
    connectionPromise = mongoose.connect(url, {
      serverSelectionTimeoutMS: 10000,
      maxPoolSize: 10,
      minPoolSize: 0
    }).then(() => {
      console.log("MongoDB connected successfully.");
      return mongoose.connection;
    }).catch(error => {
      connectionPromise = null;
      console.error(
        "MongoDB connection failed. Check Atlas cluster health, MONGODB_URI, and Atlas Network Access."
      );
      throw error;
    });
  }

  return connectionPromise;
};

module.exports = connectDB;
