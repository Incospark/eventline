const { describe, test, before, after, afterEach } = require('node:test');

const assert = require('node:assert/strict');
const mongoose = require('mongoose');

const { connectTestDB, clearTestDB, closeTestDB } = require('./setup');

const { User } = require('../src/models');

describe('Database Infrastructure', () => {
  before(async () => {
    await connectTestDB();
  });

  afterEach(async () => {
    await clearTestDB();
  });

  after(async () => {
    await closeTestDB();
  });

  test('connects to isolated test database', () => {
    assert.equal(mongoose.connection.readyState, 1);
    assert.equal(mongoose.connection.name, 'eventline_test');
  });

  test('creates and retrieves a test user', async () => {
    const user = await User.create({
      name: 'Database Test User',
      email: 'database-test@example.com',
      password: 'test-only-placeholder',
    });

    const result = await User.findById(user._id);

    assert.ok(result);
    assert.equal(result.name, 'Database Test User');
    assert.equal(result.role, 'user');
  });

  test('cleans database between tests', async () => {
    const count = await User.countDocuments();

    assert.equal(count, 0);
  });

  test('supports MongoDB transactions', async () => {
    const session = await mongoose.startSession();

    try {
      await session.withTransaction(async () => {
        await User.create(
          [
            {
              name: 'Transaction Test User',
              email: 'transaction@example.com',
              password: 'test-only-placeholder',
            },
          ],
          { session }
        );
      });

      assert.equal(await User.countDocuments(), 1);
    } finally {
      await session.endSession();
    }
  });
});
