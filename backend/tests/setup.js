const mongoose = require('mongoose');
const crypto = require('node:crypto');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

let replicaSet;
let databaseReady = false;

async function connectTestDB() {
  if (mongoose.connection.readyState !== 0) {
    throw new Error('An existing database connection was detected');
  }

  process.env.NODE_ENV = 'test';

  process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');

  process.env.CLIENT_ORIGIN = 'http://localhost:5173';

  try {
    replicaSet = await MongoMemoryReplSet.create({
      replSet: {
        count: 1,
        storageEngine: 'wiredTiger',
      },
    });

    const uri = replicaSet.getUri();

    console.log('Temporary MongoDB replica set started');

    await mongoose.connect(uri, {
      dbName: 'eventline_test',
      serverSelectionTimeoutMS: 10000,
    });

    const models = require('../src/models');

    await Promise.all(Object.values(models).map((model) => model.init()));

    databaseReady = true;

    console.log('Isolated test database connected');
  } catch (error) {
    await closeTestDB();
    throw error;
  }
}

async function clearTestDB() {
  if (!databaseReady) {
    return;
  }

  if (
    process.env.NODE_ENV !== 'test' ||
    mongoose.connection.readyState !== 1 ||
    mongoose.connection.name !== 'eventline_test' ||
    !['127.0.0.1', 'localhost'].includes(mongoose.connection.host)
  ) {
    throw new Error('Unsafe database cleanup prevented');
  }

  const collections = mongoose.connection.collections;

  for (const collection of Object.values(collections)) {
    await collection.deleteMany({});
  }
}

async function closeTestDB() {
  databaseReady = false;

  try {
    await mongoose.disconnect();
  } finally {
    if (replicaSet) {
      await replicaSet.stop();
      replicaSet = undefined;
    }
  }
}

module.exports = {
  connectTestDB,
  clearTestDB,
  closeTestDB,
};
