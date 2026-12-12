const { mongo: { MongoClient } } = require('mongoose');

function verifyDatabaseTarget(uri, expectedName) {
  // The driver parses SRV and replica-set connection strings without connecting.
  if (!expectedName || /^(?:admin|config|local|test|eventline_(?:test|demo)(?:[_-].*)?)$/i.test(expectedName)) {
    throw new Error('A dedicated database name is required');
  }
  if (new MongoClient(uri).options.dbName !== expectedName) {
    throw new Error('The MongoDB database does not match the configured target');
  }
}

module.exports = { verifyDatabaseTarget };
