// ============================================================
// EVENTLINE — HEALTH AND DATABASE RECOVERY INTEGRATION TESTS
// ============================================================

// ============================================================
// 1. IMPORTS
// ============================================================

const { describe, test, before, after } = require('node:test');

const assert = require('node:assert/strict');

const request = require('supertest');

const mongoose = require('mongoose');

const { connectTestDB, closeTestDB } = require('./setup');

// ============================================================
// 2. TEST STATE
// ============================================================

let app;

// ============================================================
// 3. TEST ENVIRONMENT INITIALIZATION
// ============================================================

before(() => {
  process.env.NODE_ENV = 'test';

  process.env.CLIENT_ORIGIN = 'http://localhost:5173';

  // Ensure that no existing database connection is active.

  assert.equal(
    mongoose.connection.readyState,
    0,
    'Health tests must start without a database connection'
  );

  // Import only the Express application.
  // Do not import server.js or connect to MongoDB Atlas.

  app = require('../src/app');
});

// ============================================================
// 4. TEST ENVIRONMENT CLEANUP
// ============================================================

after(async () => {
  await closeTestDB();
});

// ============================================================
// 5. HELPER FUNCTIONS
// ============================================================

async function getHealth() {
  return request(app).get('/api/health');
}

function assertHealthyResponse(response) {
  assert.equal(response.status, 200);

  assert.deepEqual(response.body, {
    status: 'success',
    message: 'Eventline API is running',
    database: 'connected',
  });
}

function assertUnavailableResponse(response) {
  assert.equal(response.status, 503);

  assert.deepEqual(response.body, {
    status: 'unavailable',
    message: 'Database is not connected',
    database: 'disconnected',
  });
}

// ============================================================
// 6. DISCONNECTED DATABASE HEALTH TESTS
// ============================================================

describe('Disconnected Database Health', () => {
  test('returns HTTP 503 when the database is disconnected', async () => {
    assert.equal(mongoose.connection.readyState, 0);

    const response = await getHealth();

    assert.equal(response.status, 503);
  });

  test('returns the correct unavailable health response', async () => {
    const response = await getHealth();

    assertUnavailableResponse(response);
  });

  test('returns JSON when the database is disconnected', async () => {
    const response = await getHealth();

    assert.match(response.headers['content-type'], /application\/json/);

    assertUnavailableResponse(response);
  });

  test('allows unauthenticated health checks while disconnected', async () => {
    const response = await request(app).get('/api/health');

    assert.equal(response.status, 503);

    assert.notEqual(response.status, 401);

    assert.notEqual(response.status, 403);
  });
});

// ============================================================
// 7. CONNECTED DATABASE HEALTH TESTS
// ============================================================

describe('Connected Database Health', () => {
  before(async () => {
    await connectTestDB();
  });

  after(async () => {
    await closeTestDB();
  });

  test('returns HTTP 200 when the database is connected', async () => {
    assert.equal(mongoose.connection.readyState, 1);

    const response = await getHealth();

    assert.equal(response.status, 200);
  });

  test('returns the correct healthy response', async () => {
    const response = await getHealth();

    assertHealthyResponse(response);
  });

  test('returns JSON when the database is connected', async () => {
    const response = await getHealth();

    assert.match(response.headers['content-type'], /application\/json/);

    assertHealthyResponse(response);
  });

  test('allows unauthenticated health checks while connected', async () => {
    const response = await request(app).get('/api/health');

    assertHealthyResponse(response);
  });

  test('does not expose sensitive database information', async () => {
    const response = await getHealth();

    assertHealthyResponse(response);

    const responseText = JSON.stringify(response.body);

    assert.equal(responseText.includes('mongodb://'), false);

    assert.equal(responseText.includes('mongodb+srv://'), false);

    assert.equal(responseText.includes('eventline_test'), false);

    assert.equal(responseText.includes(process.env.JWT_SECRET), false);

    assert.equal(Object.hasOwn(response.body, 'stack'), false);

    assert.equal(Object.hasOwn(response.body, 'password'), false);

    assert.equal(Object.hasOwn(response.body, 'uri'), false);
  });

  test('returns consistent results across concurrent health checks', async () => {
    const responses = await Promise.all(Array.from({ length: 20 }, () => getHealth()));

    assert.equal(responses.length, 20);

    for (const response of responses) {
      assertHealthyResponse(response);
    }
  });
});

// ============================================================
// 8. DATABASE DISCONNECTION AND RECOVERY TESTS
// ============================================================

describe('Database Disconnection and Recovery', () => {
  test('changes health status from HTTP 200 to HTTP 503 after database disconnection', async () => {
    try {
      // Start an isolated temporary MongoDB replica set.

      await connectTestDB();

      assert.equal(mongoose.connection.readyState, 1);

      const healthyResponse = await getHealth();

      assertHealthyResponse(healthyResponse);

      // Disconnect and stop the temporary database.

      await closeTestDB();

      assert.equal(mongoose.connection.readyState, 0);

      const unavailableResponse = await getHealth();

      assertUnavailableResponse(unavailableResponse);
    } finally {
      await closeTestDB();
    }
  });

  test('restores healthy status after database recovery', async () => {
    try {
      // Phase 1: Database connected.

      await connectTestDB();

      assert.equal(mongoose.connection.readyState, 1);

      const initialResponse = await getHealth();

      assertHealthyResponse(initialResponse);

      // Phase 2: Database disconnected.

      await closeTestDB();

      assert.equal(mongoose.connection.readyState, 0);

      const disconnectedResponse = await getHealth();

      assertUnavailableResponse(disconnectedResponse);

      // Phase 3: Database connection restored.

      await connectTestDB();

      assert.equal(mongoose.connection.readyState, 1);

      // Verify actual database communication.

      const pingResult = await mongoose.connection.db.admin().ping();

      assert.equal(pingResult.ok, 1);

      // Phase 4: API health restored.

      const recoveredResponse = await getHealth();

      assertHealthyResponse(recoveredResponse);
    } finally {
      await closeTestDB();
    }
  });
});
