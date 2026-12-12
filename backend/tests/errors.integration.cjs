// ============================================================
// EVENTLINE — ADVANCED ERROR-HANDLING INTEGRATION TESTS
// ============================================================

// ============================================================
// 1. IMPORTS
// ============================================================

const { describe, test, before, beforeEach, afterEach, after } = require('node:test');

const assert = require('node:assert/strict');

const request = require('supertest');

const mongoose = require('mongoose');

const jwt = require('jsonwebtoken');

const bcrypt = require('bcryptjs');

const { connectTestDB, clearTestDB, closeTestDB } = require('./setup');

const { User, Event, Booking } = require('../src/models');

// ============================================================
// 2. TEST STATE
// ============================================================

let app;

let adminToken;

let customerToken;

let passwordHash;

const DAY = 24 * 60 * 60 * 1000;

const SENSITIVE_MARKER = 'EVENTLINE_PRIVATE_TEST_VALUE_12345';

// ============================================================
// 3. TEST ENVIRONMENT INITIALIZATION
// ============================================================

before(async () => {
  await connectTestDB();

  app = require('../src/app');

  passwordHash = await bcrypt.hash('ErrorTestingPassword123!', 12);
});

// ============================================================
// 4. TEST DATA INITIALIZATION
// ============================================================

beforeEach(async () => {
  const admin = await User.create({
    name: 'Error Testing Administrator',
    email: 'admin@example.com',
    password: passwordHash,
    role: 'admin',
  });

  const customer = await User.create({
    name: 'Error Testing Customer',
    email: 'customer@example.com',
    password: passwordHash,
    role: 'user',
  });

  adminToken = jwt.sign(
    {
      sub: String(admin._id),
    },
    process.env.JWT_SECRET,
    {
      algorithm: 'HS256',
      expiresIn: '1h',
    }
  );

  customerToken = jwt.sign(
    {
      sub: String(customer._id),
    },
    process.env.JWT_SECRET,
    {
      algorithm: 'HS256',
      expiresIn: '1h',
    }
  );
});

// ============================================================
// 5. DATABASE CLEANUP
// ============================================================

afterEach(async () => {
  await clearTestDB();
});

after(async () => {
  await closeTestDB();
});

// ============================================================
// 6. HELPER FUNCTIONS
// ============================================================

function eventData(overrides = {}) {
  return {
    code: 'ERROR-TEST-001',

    name: 'Eventline Error Testing Conference',

    venue: 'New Delhi Convention Center',

    category: 'Conference',

    date: new Date(Date.now() + 30 * DAY).toISOString(),

    price: 49900,

    totalSeats: 100,

    ...overrides,
  };
}

async function createEvent(overrides = {}) {
  return request(app)
    .post('/api/events')
    .set('Authorization', `Bearer ${adminToken}`)
    .send(eventData(overrides));
}

async function createStoredEvent(overrides = {}) {
  const response = await createEvent(overrides);

  assert.equal(response.status, 201, JSON.stringify(response.body));

  return response.body;
}

function assertErrorResponse(response, expectedStatus) {
  assert.equal(response.status, expectedStatus);

  assert.match(response.headers['content-type'], /application\/json/);

  assert.ok(response.body);

  assert.equal(typeof response.body.message, 'string');

  assert.ok(response.body.message.trim().length > 0);

  assert.equal(Object.hasOwn(response.body, 'stack'), false);

  assert.equal(Object.hasOwn(response.body, 'password'), false);

  assert.equal(Object.hasOwn(response.body, 'token'), false);
}

function assertNoSensitiveInformation(response, extraValues = []) {
  const responseText = JSON.stringify(response.body);

  const sensitiveValues = [
    SENSITIVE_MARKER,
    'mongodb://',
    'mongodb+srv://',
    'node_modules',
    'eventline_test',
    process.env.JWT_SECRET,
    ...extraValues,
  ];

  for (const value of sensitiveValues) {
    if (typeof value === 'string' && value.length) {
      assert.equal(responseText.includes(value), false, 'Response contains sensitive information');
    }
  }
}

// ============================================================
// 7. STANDARD HTTP ERROR RESPONSES
// ============================================================

describe('Standard HTTP Error Responses', () => {
  test('returns a structured HTTP 400 validation error', async () => {
    const response = await createEvent({
      price: -100,
    });

    assertErrorResponse(response, 400);
  });

  test('returns a structured HTTP 401 authentication error', async () => {
    const response = await request(app).get('/api/bookings/me');

    assertErrorResponse(response, 401);
  });

  test('returns a structured HTTP 403 authorization error', async () => {
    const response = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${customerToken}`)
      .send(eventData());

    assertErrorResponse(response, 403);
  });

  test('returns a structured HTTP 404 resource error', async () => {
    const id = new mongoose.Types.ObjectId();

    const response = await request(app).get(`/api/events/${id}`);

    assertErrorResponse(response, 404);
  });

  test('returns a structured HTTP 404 unknown-route error', async () => {
    const response = await request(app).get('/api/unknown-error-test-route');

    assertErrorResponse(response, 404);

    assert.deepEqual(response.body, {
      message: 'Not found',
    });
  });

  test('returns a structured HTTP 409 duplicate-record error', async () => {
    await createStoredEvent();

    const response = await createEvent();

    assertErrorResponse(response, 409);

    assert.deepEqual(response.body, {
      message: 'Duplicate value',
    });
  });

  test('returns a structured HTTP 409 booking conflict', async () => {
    const event = await createStoredEvent({
      totalSeats: 1,
    });

    const response = await request(app)
      .post(`/api/events/${event._id}/book`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        tickets: 2,
      });

    assertErrorResponse(response, 409);
  });
});

// ============================================================
// 8. REQUEST PARSING ERROR HANDLING
// ============================================================

describe('Request Parsing Error Handling', () => {
  test('returns HTTP 400 for malformed JSON', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .set('Content-Type', 'application/json')
      .send('{"name":');

    assertErrorResponse(response, 400);
  });

  test('sanitizes malformed JSON parser messages', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .set('Content-Type', 'application/json')
      .send('{"password": invalid}');

    assertErrorResponse(response, 400);

    assert.equal(response.body.message, 'Malformed JSON request body');
  });

  test('does not expose sensitive malformed JSON fragments', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .set('Content-Type', 'application/json')
      .send(`{"password":${SENSITIVE_MARKER}}`);

    assertErrorResponse(response, 400);

    assertNoSensitiveInformation(response);
  });

  test('returns HTTP 413 for oversized JSON bodies', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'A'.repeat(40 * 1024),
      });

    assertErrorResponse(response, 413);
  });

  test('returns a standardized oversized-body message', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'A'.repeat(40 * 1024),
      });

    assertErrorResponse(response, 413);

    assert.equal(response.body.message, 'Request body exceeds the allowed size');
  });

  test('returns HTTP 415 for unsupported content types', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .set('Content-Type', 'text/plain')
      .send('Unsupported request body');

    assertErrorResponse(response, 415);

    assert.equal(response.body.message, 'Content-Type must be application/json');
  });

  test('accepts JSON requests with UTF-8 charset', async () => {
    const response = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Content-Type', 'application/json; charset=utf-8')
      .send(JSON.stringify(eventData()));

    assert.equal(response.status, 201);
  });

  test('rejects unsupported JSON character encodings', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .set('Content-Type', 'application/json; charset=iso-8859-1')
      .send(
        JSON.stringify({
          name: 'Invalid Charset User',
        })
      );

    assertErrorResponse(response, 415);

    assertNoSensitiveInformation(response);
  });
});

// ============================================================
// 9. DATABASE ERROR SANITIZATION
// ============================================================

describe('Database Error Sanitization', () => {
  test('returns HTTP 400 for malformed database identifiers', async () => {
    const response = await request(app).get('/api/events/invalid-object-id');

    assertErrorResponse(response, 400);
  });

  test('sanitizes Mongoose identifier casting errors', async () => {
    const response = await request(app).get(`/api/events/${SENSITIVE_MARKER}`);

    assertErrorResponse(response, 400);

    assert.equal(response.body.message, 'Invalid resource identifier');

    assertNoSensitiveInformation(response);
  });

  test('uses the model validation message for other Mongoose casting errors', async (t) => {
    const failure = new mongoose.Error.CastError('Number', 'synthetic invalid price', 'price');
    t.mock.method(Event, 'find', () => {
      throw failure;
    });

    const response = await request(app).get('/api/events');

    assertErrorResponse(response, 400);
    assert.deepEqual(response.body, { message: 'Invalid data' });
  });

  test('returns HTTP 400 for invalid model fields', async () => {
    const response = await createEvent({
      category: 'InvalidCategory',
    });

    assertErrorResponse(response, 400);
  });

  test('sanitizes Mongoose model validation errors', async () => {
    const response = await createEvent({
      category: SENSITIVE_MARKER,
    });

    assertErrorResponse(response, 400);

    assert.equal(response.body.message, 'Invalid data');

    assertNoSensitiveInformation(response);
  });

  test('does not expose duplicate event code details', async () => {
    await createStoredEvent({
      code: SENSITIVE_MARKER,
    });

    const response = await createEvent({
      code: SENSITIVE_MARKER,
    });

    assertErrorResponse(response, 409);

    assertNoSensitiveInformation(response);

    assert.deepEqual(response.body, {
      message: 'Duplicate value',
    });
  });

  test('does not expose duplicate user email details', async () => {
    const email = 'customer@example.com';

    const response = await request(app).post('/api/auth/register').send({
      name: 'Duplicate User',
      email,
      password: 'DuplicatePassword123!',
    });

    assertErrorResponse(response, 409);

    assertNoSensitiveInformation(response, [email]);
  });
});

// ============================================================
// 10. UNEXPECTED SERVER ERROR HANDLING
// ============================================================

describe('Unexpected Server Error Handling', () => {
  test('keeps unexpected library errors private even when they carry a client status', async (t) => {
    const failure = Object.assign(new Error('Private diagnostic for a synthetic database failure'), {
      name: 'SyntheticDiagnostic',
      code: 'SYNTHETIC_PRIVATE_CODE',
      status: 409,
    });
    t.mock.method(Event, 'find', () => {
      throw failure;
    });
    const errorLog = t.mock.method(console, 'error', () => {});

    const response = await request(app).get('/api/events');

    assertErrorResponse(response, 500);
    assert.deepEqual(response.body, { message: 'Internal server error' });
    assert.deepEqual(errorLog.mock.calls.map(({ arguments: args }) => args), [
      ['[Eventline API] Unexpected request error'],
    ]);
  });

  test('returns HTTP 500 when an event query fails unexpectedly', async () => {
    const original = Event.find;

    try {
      Event.find = function () {
        throw new Error('Simulated database query failure');
      };

      const response = await request(app).get('/api/events');

      assertErrorResponse(response, 500);

      assert.deepEqual(response.body, {
        message: 'Internal server error',
      });
    } finally {
      Event.find = original;
    }
  });

  test('does not expose sensitive internal exception messages', async () => {
    const original = Event.find;

    try {
      Event.find = function () {
        throw new Error(SENSITIVE_MARKER);
      };

      const response = await request(app).get('/api/events');

      assertErrorResponse(response, 500);

      assertNoSensitiveInformation(response);
    } finally {
      Event.find = original;
    }
  });

  test('does not expose database connection strings from internal exceptions', async () => {
    const original = Event.find;

    const fakeConnectionString = 'mongodb://fake-user:fake-password@localhost/test';

    try {
      Event.find = function () {
        throw new Error(fakeConnectionString);
      };

      const response = await request(app).get('/api/events');

      assertErrorResponse(response, 500);

      assertNoSensitiveInformation(response, [fakeConnectionString]);
    } finally {
      Event.find = original;
    }
  });

  test('handles asynchronous database operation failures', async () => {
    const original = Event.countDocuments;

    try {
      Event.countDocuments = async function () {
        throw new Error('Simulated asynchronous failure');
      };

      const response = await request(app).get('/api/events');

      assertErrorResponse(response, 500);

      assert.deepEqual(response.body, {
        message: 'Internal server error',
      });
    } finally {
      Event.countDocuments = original;
    }
  });

  test('continues serving requests after an internal error', async () => {
    const original = Event.find;

    try {
      Event.find = function () {
        throw new Error('Temporary simulated failure');
      };

      const failedResponse = await request(app).get('/api/events');

      assertErrorResponse(failedResponse, 500);
    } finally {
      Event.find = original;
    }

    const recoveredResponse = await request(app).get('/api/events');

    assert.equal(recoveredResponse.status, 200);

    const healthResponse = await request(app).get('/api/health');

    assert.equal(healthResponse.status, 200);
  });
});

// ============================================================
// 11. DATABASE INTEGRITY AFTER ERRORS
// ============================================================

describe('Database Integrity After Errors', () => {
  test('does not create users after malformed registration requests', async () => {
    const beforeCount = await User.countDocuments();

    const response = await request(app)
      .post('/api/auth/register')
      .set('Content-Type', 'application/json')
      .send('{"email":');

    assertErrorResponse(response, 400);

    const afterCount = await User.countDocuments();

    assert.equal(afterCount, beforeCount);
  });

  test('does not create events after invalid model validation', async () => {
    const response = await createEvent({
      category: 'InvalidCategory',
    });

    assertErrorResponse(response, 400);

    assert.equal(await Event.countDocuments(), 0);
  });

  test('preserves booking inventory after unexpected booking errors', async () => {
    const event = await createStoredEvent({
      totalSeats: 10,
    });

    const original = Booking.create;

    try {
      Booking.create = async function () {
        throw new Error(SENSITIVE_MARKER);
      };

      const response = await request(app)
        .post(`/api/events/${event._id}/book`)
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          tickets: 3,
        });

      assertErrorResponse(response, 500);

      assertNoSensitiveInformation(response);
    } finally {
      Booking.create = original;
    }

    const storedEvent = await Event.findById(event._id);

    assert.equal(storedEvent.availableSeats, 10);

    assert.equal(
      await Booking.countDocuments({
        event: event._id,
      }),
      0
    );
  });

  test('preserves existing records after duplicate creation errors', async () => {
    const event = await createStoredEvent();

    const response = await createEvent({
      name: 'Duplicate Event',
    });

    assertErrorResponse(response, 409);

    assert.equal(await Event.countDocuments(), 1);

    const storedEvent = await Event.findById(event._id);

    assert.equal(storedEvent.name, event.name);

    assert.equal(storedEvent.availableSeats, event.availableSeats);
  });
});
