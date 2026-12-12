// ============================================================
// EVENTLINE - ADVANCED API VALIDATION INTEGRATION TESTS
// ============================================================

const { describe, test, before, beforeEach, afterEach, after } = require('node:test');

const assert = require('node:assert/strict');
const request = require('supertest');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');

const { connectTestDB, clearTestDB, closeTestDB } = require('./setup');

const { User, Event, Booking } = require('../src/models');

let app;
let passwordHash;

let administrator;
let customer;

let adminToken;
let customerToken;

const DAY = 24 * 60 * 60 * 1000;

// ============================================================
// 1. DATABASE LIFECYCLE
// ============================================================

before(async () => {
  await connectTestDB();

  app = require('../src/app');

  passwordHash = await bcrypt.hash('ValidationTestPassword123!', 12);
});

beforeEach(async () => {
  administrator = await User.create({
    name: 'Validation Test Administrator',
    email: 'admin@example.com',
    password: passwordHash,
    role: 'admin',
  });

  customer = await User.create({
    name: 'Validation Test Customer',
    email: 'customer@example.com',
    password: passwordHash,
    role: 'user',
  });

  adminToken = createToken(administrator);
  customerToken = createToken(customer);
});

afterEach(async () => {
  await clearTestDB();
});

after(async () => {
  await closeTestDB();
});

// ============================================================
// 2. TEST HELPERS
// ============================================================

function createToken(user) {
  return jwt.sign(
    {
      sub: user._id.toString(),
    },
    process.env.JWT_SECRET,
    {
      algorithm: 'HS256',
      expiresIn: '1h',
    }
  );
}

function futureDate(days = 30) {
  return new Date(Date.now() + days * DAY).toISOString();
}

function eventData(overrides = {}) {
  return {
    code: 'VALIDATION-001',
    name: 'Eventline Validation Conference',
    venue: 'New Delhi Convention Center',
    category: 'Conference',
    date: futureDate(),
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

async function assertNoEvents() {
  assert.equal(await Event.countDocuments(), 0);
}

function listEvents(query = {}) {
  return request(app).get('/api/events').query(query);
}

// ============================================================
// 3. HTTP REQUEST BODY VALIDATION
// ============================================================

describe('HTTP Request Body Validation', () => {
  test('requires a JSON object on each route that consumes request fields', async () => {
    const event = await createStoredEvent();
    const requests = [
      request(app).post('/api/auth/register'),
      request(app).post('/api/auth/login'),
      request(app).post('/api/events').set('Authorization', `Bearer ${adminToken}`),
      request(app).put(`/api/events/${event._id}`).set('Authorization', `Bearer ${adminToken}`),
      request(app).post(`/api/events/${event._id}/add-seats`).set('Authorization', `Bearer ${adminToken}`),
      request(app).post(`/api/events/${event._id}/book`).set('Authorization', `Bearer ${customerToken}`),
    ];

    for (const invalidRequest of requests) {
      const response = await invalidRequest.send([]).expect(400);
      assert.deepEqual(response.body, { message: 'Request body must be a JSON object' });
    }

    const stored = await Event.findById(event._id);
    assert.equal(stored.availableSeats, event.availableSeats);
    assert.equal(stored.totalSeats, event.totalSeats);
    assert.equal(await Event.countDocuments(), 1);
    assert.equal(await Booking.countDocuments(), 0);
  });

  test('rejects malformed JSON request bodies', async () => {
    const response = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Content-Type', 'application/json')
      .send('{"name": "Broken JSON"');

    assert.equal(response.status, 400);

    await assertNoEvents();
  });

  test('rejects request bodies exceeding the 32 KB limit', async () => {
    const response = await createEvent({
      name: 'A'.repeat(40 * 1024),
    });

    assert.equal(response.status, 413);

    await assertNoEvents();
  });

  test('rejects empty event creation request bodies', async () => {
    const response = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Content-Type', 'application/json')
      .send({});

    assert.equal(response.status, 400);

    await assertNoEvents();
  });

  test('rejects unsupported request content types', async () => {
    const response = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Content-Type', 'text/plain')
      .send('Unsupported request body');

    assert.equal(response.status, 415);

    await assertNoEvents();
  });

  test('rejects JSON array request bodies', async () => {
    const response = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send([]);

    assert.equal(response.status, 400);

    await assertNoEvents();
  });

  test('rejects JSON null request bodies', async () => {
    const response = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Content-Type', 'application/json')
      .send('null');

    assert.equal(response.status, 400);

    await assertNoEvents();
  });
});

// ============================================================
// 4. TEXT FIELD VALIDATION
// ============================================================

describe('Text Field Validation', () => {
  test('rejects event names exceeding 200 characters', async () => {
    const response = await createEvent({
      name: 'A'.repeat(201),
    });

    assert.equal(response.status, 400);

    await assertNoEvents();
  });

  test('accepts event names containing exactly 200 characters', async () => {
    const name = 'A'.repeat(200);

    const response = await createEvent({
      name,
    });

    assert.equal(response.status, 201);
    assert.equal(response.body.name, name);
  });

  test('rejects whitespace-only event names', async () => {
    const response = await createEvent({
      name: '     ',
    });

    assert.equal(response.status, 400);

    await assertNoEvents();
  });

  test('rejects whitespace-only event venues', async () => {
    const response = await createEvent({
      venue: '     ',
    });

    assert.equal(response.status, 400);

    await assertNoEvents();
  });

  test('rejects object-based event names', async () => {
    const response = await createEvent({
      name: {
        value: 'Invalid Event Name',
      },
    });

    assert.equal(response.status, 400);

    await assertNoEvents();
  });

  test('rejects array-based event venues', async () => {
    const response = await createEvent({
      venue: ['New Delhi', 'Mumbai'],
    });

    assert.equal(response.status, 400);

    await assertNoEvents();
  });

  test('normalizes surrounding whitespace in event fields', async () => {
    const response = await createEvent({
      code: '  validation-001  ',
      name: '  Eventline Conference  ',
      venue: '  New Delhi  ',
    });

    assert.equal(response.status, 201);

    assert.equal(response.body.code, 'VALIDATION-001');

    assert.equal(response.body.name, 'Eventline Conference');

    assert.equal(response.body.venue, 'New Delhi');
  });
});

// ============================================================
// 5. DATE VALIDATION AND FILTERING
// ============================================================

describe('Date Validation and Filtering', () => {
  test('uses UTC for zone-free event timestamps and search boundaries', async () => {
    const day = futureDate().slice(0, 10);
    const time = `${day}T15:30`;
    const included = await createStoredEvent({ code: 'EXACT-UTC', date: time });
    await createStoredEvent({ code: 'LATER-UTC', date: `${day}T15:31Z` });
    assert.equal(included.date, `${time}:00.000Z`);

    const response = await listEvents({ from: time, to: time }).expect(200);
    assert.deepEqual(response.body.items.map(({ code }) => code), ['EXACT-UTC']);
  });

  test('rejects invalid start-date query parameters', async () => {
    const response = await listEvents({
      from: 'invalid-date',
    });

    assert.equal(response.status, 400);
  });

  test('rejects invalid end-date query parameters', async () => {
    const response = await listEvents({
      to: 'invalid-date',
    });

    assert.equal(response.status, 400);
  });

  test('rejects reversed date ranges', async () => {
    const response = await listEvents({
      from: futureDate(40),
      to: futureDate(20),
    });

    assert.equal(response.status, 400);
  });

  test('includes the entire selected UTC end-date', async () => {
    const selectedDay = futureDate(30).slice(0, 10);

    const nextDay = new Date(Date.parse(`${selectedDay}T00:00:00.000Z`) + DAY).toISOString();

    await createStoredEvent({
      code: 'END-DATE-001',
      date: `${selectedDay}T00:00:00.000Z`,
    });

    await createStoredEvent({
      code: 'END-DATE-002',
      date: `${selectedDay}T23:59:59.999Z`,
    });

    await createStoredEvent({
      code: 'END-DATE-003',
      date: nextDay,
    });

    const response = await listEvents({
      to: selectedDay,
    });

    assert.equal(response.status, 200);
    assert.equal(response.body.total, 2);

    assert.deepEqual(
      response.body.items.map((event) => event.code),
      ['END-DATE-001', 'END-DATE-002']
    );
  });

  test('preserves exact timestamp end-date filtering', async () => {
    const selectedDay = futureDate(30).slice(0, 10);

    await createStoredEvent({
      code: 'TIME-001',
      date: `${selectedDay}T10:00:00.000Z`,
    });

    await createStoredEvent({
      code: 'TIME-002',
      date: `${selectedDay}T18:00:00.000Z`,
    });

    const response = await listEvents({
      to: `${selectedDay}T12:00:00.000Z`,
    });

    assert.equal(response.status, 200);
    assert.equal(response.body.total, 1);

    assert.equal(response.body.items[0].code, 'TIME-001');
  });

  test('rejects impossible calendar dates', async () => {
    const year = new Date().getUTCFullYear() + 2;

    const response = await createEvent({
      date: `${year}-02-30T12:00:00.000Z`,
    });

    assert.equal(response.status, 400);

    await assertNoEvents();
  });
});

// ============================================================
// 6. NUMERIC QUERY VALIDATION
// ============================================================

describe('Numeric Query Validation', () => {
  const invalidQueries = [
    {
      name: 'negative minimum prices',
      query: { minPrice: '-1' },
    },
    {
      name: 'fractional minimum prices',
      query: { minPrice: '1.5' },
    },
    {
      name: 'non-numeric minimum prices',
      query: { minPrice: 'abc' },
    },
    {
      name: 'negative maximum prices',
      query: { maxPrice: '-1' },
    },
    {
      name: 'maximum prices above the supported limit',
      query: { maxPrice: '100000001' },
    },
    {
      name: 'fractional page numbers',
      query: { page: '1.5' },
    },
    {
      name: 'non-numeric page numbers',
      query: { page: 'abc' },
    },
    {
      name: 'page numbers above the supported limit',
      query: { page: '10001' },
    },
    {
      name: 'zero page limits',
      query: { limit: '0' },
    },
    {
      name: 'fractional page limits',
      query: { limit: '2.5' },
    },
    {
      name: 'empty minimum prices',
      query: { minPrice: '' },
    },
    {
      name: 'whitespace-only maximum prices',
      query: { maxPrice: '   ' },
    },
    {
      name: 'hexadecimal price values',
      query: { minPrice: '0x10' },
    },
    {
      name: 'scientific notation page numbers',
      query: { page: '1e2' },
    },
    {
      name: 'empty page numbers',
      query: { page: '' },
    },
  ];

  for (const scenario of invalidQueries) {
    test(`rejects ${scenario.name}`, async () => {
      const response = await listEvents(scenario.query);

      assert.equal(response.status, 400, JSON.stringify(response.body));
    });
  }

  test('accepts a minimum ticket price of zero', async () => {
    const response = await listEvents({
      minPrice: '0',
    });

    assert.equal(response.status, 200);
  });

  test('accepts the maximum supported page number', async () => {
    const response = await listEvents({
      page: '10000',
    });

    assert.equal(response.status, 200);
    assert.equal(response.body.page, 10000);
  });

  test('accepts the maximum supported page limit', async () => {
    const response = await listEvents({
      limit: '100',
    });

    assert.equal(response.status, 200);
    assert.equal(response.body.limit, 100);
  });
});

// ============================================================
// 7. QUERY PARAMETER SECURITY
// ============================================================

describe('Query Parameter Security', () => {
  test('rejects repeated event name parameters', async () => {
    const response = await request(app).get('/api/events?name=Conference&name=Concert');

    assert.equal(response.status, 400);
  });

  test('rejects repeated pagination parameters', async () => {
    const response = await request(app).get('/api/events?page=1&page=2');

    assert.equal(response.status, 400);
  });

  test('rejects object-based event name filters', async () => {
    const response = await request(app).get('/api/events?name%5Bvalue%5D=Conference');

    assert.equal(response.status, 400);
  });

  test('rejects MongoDB operator injection in category filters', async () => {
    await createStoredEvent();

    const response = await request(app).get('/api/events?category%5B%24ne%5D=Sports');

    assert.equal(response.status, 400);
  });

  test('rejects MongoDB operator injection in login emails', async () => {
    const response = await request(app)
      .post('/api/auth/login')
      .send({
        email: {
          $ne: null,
        },
        password: 'ValidationTestPassword123!',
      });

    assert.equal(response.status, 400);

    assert.equal(response.body.token, undefined);
  });

  test('treats regular expression characters as literal search text', async () => {
    await createStoredEvent({
      code: 'REGEX-001',
      name: 'Ordinary Conference',
    });

    await createStoredEvent({
      code: 'REGEX-002',
      name: 'Developer .* Workshop',
    });

    const response = await listEvents({
      name: '.*',
    });

    assert.equal(response.status, 200);
    assert.equal(response.body.total, 1);

    assert.equal(response.body.items[0].code, 'REGEX-002');
  });
});

// ============================================================
// 8. IDENTIFIER VALIDATION
// ============================================================

describe('Identifier Validation', () => {
  test('rejects malformed event identifiers', async () => {
    const response = await request(app).get('/api/events/invalid-object-id');

    assert.equal(response.status, 400);
  });

  test('returns 404 for valid but nonexistent event identifiers', async () => {
    const id = new mongoose.Types.ObjectId().toString();

    const response = await request(app).get(`/api/events/${id}`);

    assert.equal(response.status, 404);
  });

  test('rejects malformed event identifiers during booking', async () => {
    const response = await request(app)
      .post('/api/events/invalid-id/book')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        tickets: 2,
      });

    assert.equal(response.status, 400);

    assert.equal(await Booking.countDocuments(), 0);
  });

  test('rejects malformed booking cancellation identifiers', async () => {
    const response = await request(app)
      .post('/api/bookings/invalid-id/cancel')
      .set('Authorization', `Bearer ${customerToken}`);

    assert.equal(response.status, 400);
  });
});

// ============================================================
// 9. BUSINESS BOUNDARY VALIDATION
// ============================================================

describe('Business Boundary Validation', () => {
  test('accepts the maximum supported ticket price', async () => {
    const response = await createEvent({
      price: 100000000,
    });

    assert.equal(response.status, 201);
    assert.equal(response.body.price, 100000000);
  });

  test('rejects ticket prices above the maximum limit', async () => {
    const response = await createEvent({
      price: 100000001,
    });

    assert.equal(response.status, 400);

    await assertNoEvents();
  });

  test('accepts the maximum supported seating capacity', async () => {
    const response = await createEvent({
      totalSeats: 1000000,
    });

    assert.equal(response.status, 201);

    assert.equal(response.body.totalSeats, 1000000);

    assert.equal(response.body.availableSeats, 1000000);
  });

  test('rejects seating capacity above the maximum limit', async () => {
    const response = await createEvent({
      totalSeats: 1000001,
    });

    assert.equal(response.status, 400);

    await assertNoEvents();
  });

  test('rejects numeric strings in event price fields', async () => {
    const response = await createEvent({
      price: '49900',
    });

    assert.equal(response.status, 400);

    await assertNoEvents();
  });

  test('rejects boolean seating capacity values', async () => {
    const response = await createEvent({
      totalSeats: true,
    });

    assert.equal(response.status, 400);

    await assertNoEvents();
  });

  test('calculates maximum supported booking totals safely', async () => {
    const event = await createStoredEvent({
      price: 100000000,
      totalSeats: 1000000,
    });

    const response = await request(app)
      .post(`/api/events/${event._id}/book`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        tickets: 1000000,
      });

    assert.equal(response.status, 201);

    assert.equal(response.body.totalPrice, 100000000000000);

    assert.ok(Number.isSafeInteger(response.body.totalPrice));

    const stored = await Event.findById(event._id);

    assert.equal(stored.availableSeats, 0);
  });
});

// ============================================================
// 10. ERROR RESPONSE AND DATABASE INTEGRITY
// ============================================================

describe('Error Response and Database Integrity', () => {
  test('does not expose stack traces in malformed JSON errors', async () => {
    const response = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Content-Type', 'application/json')
      .send('{"broken":');

    assert.equal(response.status, 400);

    assert.equal(typeof response.body.message, 'string');

    assert.equal(response.body.stack, undefined);

    assert.equal(response.body.stackTrace, undefined);
  });

  test('does not expose JWT secrets in authentication errors', async () => {
    const response = await request(app)
      .get('/api/bookings/me')
      .set('Authorization', 'Bearer invalid.token.value');

    assert.equal(response.status, 401);

    const serialized = JSON.stringify(response.body);

    assert.equal(serialized.includes(process.env.JWT_SECRET), false);
  });

  test('preserves event inventory after rejected booking requests', async () => {
    const event = await createStoredEvent();

    const invalidQuantities = [0, -1, 1.5, '5', null, true, 1000001];

    for (const tickets of invalidQuantities) {
      const response = await request(app)
        .post(`/api/events/${event._id}/book`)
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          tickets,
        });

      assert.equal(response.status, 400);
    }

    const stored = await Event.findById(event._id);

    assert.equal(stored.totalSeats, 100);
    assert.equal(stored.availableSeats, 100);

    assert.equal(await Booking.countDocuments(), 0);
  });

  test('preserves existing events after invalid update requests', async () => {
    const event = await createStoredEvent();

    const response = await request(app)
      .put(`/api/events/${event._id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send(
        eventData({
          name: 'Invalid Updated Name',
          price: -500,
        })
      );

    assert.equal(response.status, 400);

    const stored = await Event.findById(event._id);

    assert.equal(stored.name, event.name);

    assert.equal(stored.price, event.price);

    assert.equal(stored.availableSeats, event.availableSeats);
  });

  test('ignores unexpected event creation properties', async () => {
    const response = await createEvent({
      availableSeats: 999999,
      deleted: true,
      internalAdminFlag: true,
    });

    assert.equal(response.status, 201);

    assert.equal(response.body.availableSeats, 100);

    assert.equal(response.body.deleted, false);

    assert.equal(response.body.internalAdminFlag, undefined);
  });
});
