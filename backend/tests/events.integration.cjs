// ============================================================
// EVENTLINE - EVENT MANAGEMENT INTEGRATION TESTS
// ============================================================

const { describe, test, before, beforeEach, afterEach, after } = require('node:test');

const assert = require('node:assert/strict');
const request = require('supertest');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');

const { connectTestDB, clearTestDB, closeTestDB } = require('./setup');

const { User, Event } = require('../src/models');

let app;
let adminToken;
let adminPasswordHash;

const DAY = 24 * 60 * 60 * 1000;

// ============================================================
// 1. TEST DATABASE LIFECYCLE
// ============================================================

before(async () => {
  await connectTestDB();

  app = require('../src/app');

  adminPasswordHash = await bcrypt.hash('TestAdminPassword123!', 12);
});

beforeEach(async () => {
  const admin = await User.create({
    name: 'Eventline Test Admin',
    email: 'admin@example.com',
    password: adminPasswordHash,
    role: 'admin',
  });

  adminToken = jwt.sign(
    {
      sub: admin._id.toString(),
    },
    process.env.JWT_SECRET,
    {
      expiresIn: '1h',
    }
  );
});

afterEach(async () => {
  await clearTestDB();
});

after(async () => {
  await closeTestDB();
});

// ============================================================
// 2. TEST DATA AND HELPER FUNCTIONS
// ============================================================

function futureDate(days = 30) {
  return new Date(Date.now() + days * DAY).toISOString();
}

function validEvent(overrides = {}) {
  return {
    code: 'EVENT-001',
    name: 'Tech Innovation Summit',
    venue: 'New Delhi Convention Center',
    category: 'Conference',
    date: futureDate(30),
    price: 49900,
    totalSeats: 100,
    ...overrides,
  };
}

async function createEvent(overrides = {}) {
  return request(app)
    .post('/api/events')
    .set('Authorization', `Bearer ${adminToken}`)
    .send(validEvent(overrides));
}

async function createStoredEvent(overrides = {}) {
  const response = await createEvent(overrides);

  assert.equal(response.status, 201, JSON.stringify(response.body));

  return response.body;
}

async function listEvents(query = {}) {
  return request(app).get('/api/events').query(query);
}

async function seedEvents() {
  const first = await createStoredEvent({
    code: 'TECH-001',
    name: 'Tech Innovation Summit',
    venue: 'New Delhi',
    category: 'Conference',
    price: 49900,
    date: futureDate(10),
  });

  const second = await createStoredEvent({
    code: 'MUSIC-001',
    name: 'Live Music Festival',
    venue: 'Mumbai',
    category: 'Concert',
    price: 99900,
    date: futureDate(20),
  });

  const third = await createStoredEvent({
    code: 'SPORTS-001',
    name: 'Cricket Championship',
    venue: 'New Delhi',
    category: 'Sports',
    price: 19900,
    date: futureDate(30),
  });

  return [first, second, third];
}

// ============================================================
// 3. EVENT CREATION AND VALIDATION
// ============================================================

describe('Event Creation and Validation', () => {
  test('creates a valid event successfully', async () => {
    const response = await createEvent();

    assert.equal(response.status, 201);
    assert.ok(response.body._id);

    assert.equal(response.body.name, 'Tech Innovation Summit');

    assert.equal(response.body.totalSeats, 100);
    assert.equal(response.body.availableSeats, 100);

    const stored = await Event.findById(response.body._id);

    assert.ok(stored);
    assert.equal(stored.price, 49900);
    assert.equal(stored.deleted, false);
    assert.equal(await Event.countDocuments(), 1);
  });

  test('rejects duplicate event codes', async () => {
    await createStoredEvent();

    const response = await createEvent();

    assert.equal(response.status, 409);
    assert.equal(await Event.countDocuments(), 1);
  });

  test('normalizes event codes to uppercase', async () => {
    const response = await createEvent({
      code: '  tech-2027  ',
    });

    assert.equal(response.status, 201);
    assert.equal(response.body.code, 'TECH-2027');
  });

  test('rejects missing required event fields', async () => {
    const response = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});

    assert.equal(response.status, 400);
    assert.equal(await Event.countDocuments(), 0);
  });

  test('rejects invalid event categories', async () => {
    const response = await createEvent({
      category: 'InvalidCategory',
    });

    assert.equal(response.status, 400);
    assert.equal(await Event.countDocuments(), 0);
  });

  test('rejects events scheduled in the past', async () => {
    const response = await createEvent({
      date: futureDate(-1),
    });

    assert.equal(response.status, 400);
    assert.equal(await Event.countDocuments(), 0);
  });

  test('rejects invalid event dates', async () => {
    const response = await createEvent({
      date: 'invalid-date',
    });

    assert.equal(response.status, 400);
    assert.equal(await Event.countDocuments(), 0);
  });

  test('rejects negative ticket prices', async () => {
    const response = await createEvent({
      price: -100,
    });

    assert.equal(response.status, 400);
    assert.equal(await Event.countDocuments(), 0);
  });

  test('rejects fractional ticket prices', async () => {
    const response = await createEvent({
      price: 499.5,
    });

    assert.equal(response.status, 400);
    assert.equal(await Event.countDocuments(), 0);
  });

  test('supports free events', async () => {
    const response = await createEvent({
      price: 0,
    });

    assert.equal(response.status, 201);
    assert.equal(response.body.price, 0);
  });

  test('rejects zero seating capacity', async () => {
    const response = await createEvent({
      totalSeats: 0,
    });

    assert.equal(response.status, 400);
    assert.equal(await Event.countDocuments(), 0);
  });

  test('rejects seating capacity above maximum limit', async () => {
    const response = await createEvent({
      totalSeats: 1000001,
    });

    assert.equal(response.status, 400);
    assert.equal(await Event.countDocuments(), 0);
  });
});

// ============================================================
// 4. PUBLIC EVENT LISTING AND RETRIEVAL
// ============================================================

describe('Public Event Listing and Retrieval', () => {
  test('returns an empty list when no events exist', async () => {
    const response = await listEvents();

    assert.equal(response.status, 200);
    assert.deepEqual(response.body.items, []);
    assert.equal(response.body.total, 0);
    assert.equal(response.body.page, 1);
    assert.equal(response.body.limit, 20);
  });

  test('returns all upcoming events publicly', async () => {
    await seedEvents();

    const response = await listEvents();

    assert.equal(response.status, 200);
    assert.equal(response.body.items.length, 3);
    assert.equal(response.body.total, 3);
  });

  test('retrieves an individual event by ID', async () => {
    const event = await createStoredEvent();

    const response = await request(app).get(`/api/events/${event._id}`);

    assert.equal(response.status, 200);
    assert.equal(response.body._id, event._id);
    assert.equal(response.body.name, event.name);
  });

  test('returns 404 for nonexistent events', async () => {
    const id = new mongoose.Types.ObjectId();

    const response = await request(app).get(`/api/events/${id}`);

    assert.equal(response.status, 404);
  });

  test('rejects malformed event IDs', async () => {
    const response = await request(app).get('/api/events/invalid-id');

    assert.equal(response.status, 400);
  });

  test('excludes past events from public listings', async () => {
    const upcoming = await createStoredEvent();

    await Event.create({
      ...validEvent({
        code: 'PAST-001',
        date: futureDate(-5),
      }),
      availableSeats: 100,
    });

    const response = await listEvents();

    assert.equal(response.status, 200);
    assert.equal(response.body.total, 1);
    assert.equal(response.body.items[0]._id, upcoming._id);
  });

  test('excludes soft-deleted events from public listings', async () => {
    const event = await createStoredEvent();

    await Event.findByIdAndUpdate(event._id, { deleted: true });

    const response = await listEvents();

    assert.equal(response.status, 200);
    assert.equal(response.body.total, 0);
    assert.deepEqual(response.body.items, []);
  });

  test('returns 404 when retrieving a deleted event', async () => {
    const event = await createStoredEvent();

    await Event.findByIdAndUpdate(event._id, { deleted: true });

    const response = await request(app).get(`/api/events/${event._id}`);

    assert.equal(response.status, 404);
  });
});

// ============================================================
// 5. EVENT SEARCH AND FILTERING
// ============================================================

describe('Event Search and Filtering', () => {
  test('searches events by partial name', async () => {
    await seedEvents();

    const response = await listEvents({
      name: 'Innovation',
    });

    assert.equal(response.status, 200);
    assert.equal(response.body.total, 1);
    assert.equal(response.body.items[0].code, 'TECH-001');
  });

  test('supports case-insensitive event search', async () => {
    await seedEvents();

    const response = await listEvents({
      name: 'TECH INNOVATION',
    });

    assert.equal(response.status, 200);
    assert.equal(response.body.total, 1);
    assert.equal(response.body.items[0].code, 'TECH-001');
  });

  test('filters events by venue', async () => {
    await seedEvents();

    const response = await listEvents({
      venue: 'Delhi',
    });

    assert.equal(response.status, 200);
    assert.equal(response.body.total, 2);

    assert.ok(response.body.items.every((event) => event.venue === 'New Delhi'));
  });

  test('filters events by category', async () => {
    await seedEvents();

    const response = await listEvents({
      category: 'Concert',
    });

    assert.equal(response.status, 200);
    assert.equal(response.body.total, 1);
    assert.equal(response.body.items[0].category, 'Concert');
  });

  test('filters events by minimum price', async () => {
    await seedEvents();

    const response = await listEvents({
      minPrice: 49900,
    });

    assert.equal(response.status, 200);
    assert.equal(response.body.total, 2);

    assert.ok(response.body.items.every((event) => event.price >= 49900));
  });

  test('filters events by maximum price', async () => {
    await seedEvents();

    const response = await listEvents({
      maxPrice: 49900,
    });

    assert.equal(response.status, 200);
    assert.equal(response.body.total, 2);

    assert.ok(response.body.items.every((event) => event.price <= 49900));
  });

  test('filters events by combined price range', async () => {
    await seedEvents();

    const response = await listEvents({
      minPrice: 20000,
      maxPrice: 70000,
    });

    assert.equal(response.status, 200);
    assert.equal(response.body.total, 1);
    assert.equal(response.body.items[0].code, 'TECH-001');
  });

  test('rejects reversed price ranges', async () => {
    const response = await listEvents({
      minPrice: 100000,
      maxPrice: 10000,
    });

    assert.equal(response.status, 400);
  });

  test('filters events by start date', async () => {
    await seedEvents();

    const response = await listEvents({
      from: futureDate(15),
    });

    assert.equal(response.status, 200);
    assert.equal(response.body.total, 2);
  });

  test('filters events by end date', async () => {
    await seedEvents();

    const response = await listEvents({
      to: futureDate(15),
    });

    assert.equal(response.status, 200);
    assert.equal(response.body.total, 1);
    assert.equal(response.body.items[0].code, 'TECH-001');
  });

  test('filters events by combined date range', async () => {
    await seedEvents();

    const response = await listEvents({
      from: futureDate(15),
      to: futureDate(25),
    });

    assert.equal(response.status, 200);
    assert.equal(response.body.total, 1);
    assert.equal(response.body.items[0].code, 'MUSIC-001');
  });

  test('supports multiple simultaneous filters', async () => {
    await seedEvents();

    const response = await listEvents({
      venue: 'Delhi',
      category: 'Conference',
      minPrice: 40000,
      maxPrice: 60000,
    });

    assert.equal(response.status, 200);
    assert.equal(response.body.total, 1);
    assert.equal(response.body.items[0].code, 'TECH-001');
  });

  test('returns empty results for unmatched searches', async () => {
    await seedEvents();

    const response = await listEvents({
      name: 'Nonexistent Event',
    });

    assert.equal(response.status, 200);
    assert.equal(response.body.total, 0);
    assert.deepEqual(response.body.items, []);
  });

  test('treats regular expression characters as literal text', async () => {
    await seedEvents();

    await createStoredEvent({
      code: 'LITERAL-001',
      name: 'Developer .* Workshop',
    });

    const response = await listEvents({
      name: '.*',
    });

    assert.equal(response.status, 200);
    assert.equal(response.body.total, 1);
    assert.equal(response.body.items[0].code, 'LITERAL-001');
  });

  test('supports the dedicated search endpoint', async () => {
    await seedEvents();

    const response = await request(app).get('/api/events/search').query({
      category: 'Sports',
    });

    assert.equal(response.status, 200);
    assert.equal(response.body.total, 1);
    assert.equal(response.body.items[0].code, 'SPORTS-001');
  });
});

// ============================================================
// 6. PAGINATION AND SORTING
// ============================================================

describe('Pagination and Sorting', () => {
  test('supports first-page pagination', async () => {
    await seedEvents();

    const response = await listEvents({
      page: 1,
      limit: 2,
    });

    assert.equal(response.status, 200);
    assert.equal(response.body.items.length, 2);
    assert.equal(response.body.total, 3);
    assert.equal(response.body.page, 1);
    assert.equal(response.body.limit, 2);
  });

  test('supports subsequent-page pagination', async () => {
    await seedEvents();

    const response = await listEvents({
      page: 2,
      limit: 2,
    });

    assert.equal(response.status, 200);
    assert.equal(response.body.items.length, 1);
    assert.equal(response.body.total, 3);
    assert.equal(response.body.page, 2);
    assert.equal(response.body.items[0].code, 'SPORTS-001');
  });

  test('returns empty results beyond the final page', async () => {
    await seedEvents();

    const response = await listEvents({
      page: 10,
      limit: 2,
    });

    assert.equal(response.status, 200);
    assert.equal(response.body.total, 3);
    assert.deepEqual(response.body.items, []);
  });

  test('rejects invalid page numbers', async () => {
    const response = await listEvents({
      page: -1,
    });

    assert.equal(response.status, 400);
  });

  test('rejects excessive page limits', async () => {
    const response = await listEvents({
      limit: 101,
    });

    assert.equal(response.status, 400);
  });

  test('sorts events chronologically', async () => {
    await createStoredEvent({
      code: 'LATE-001',
      date: futureDate(30),
    });

    await createStoredEvent({
      code: 'EARLY-001',
      date: futureDate(10),
    });

    await createStoredEvent({
      code: 'MIDDLE-001',
      date: futureDate(20),
    });

    const response = await listEvents();

    assert.equal(response.status, 200);

    assert.deepEqual(
      response.body.items.map((event) => event.code),
      ['EARLY-001', 'MIDDLE-001', 'LATE-001']
    );
  });
});

// ============================================================
// 7. ADMIN EVENT MANAGEMENT
// ============================================================

describe('Admin Event Management', () => {
  test('updates an existing event successfully', async () => {
    const event = await createStoredEvent();

    const response = await request(app)
      .put(`/api/events/${event._id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send(
        validEvent({
          name: 'Updated Tech Summit',
          price: 59900,
          totalSeats: 150,
        })
      );

    assert.equal(response.status, 200);
    assert.equal(response.body.name, 'Updated Tech Summit');
    assert.equal(response.body.price, 59900);
    assert.equal(response.body.totalSeats, 150);
    assert.equal(response.body.availableSeats, 150);

    const stored = await Event.findById(event._id);

    assert.equal(stored.name, 'Updated Tech Summit');
    assert.equal(stored.totalSeats, 150);
  });

  test('returns 404 when updating nonexistent events', async () => {
    const id = new mongoose.Types.ObjectId();

    const response = await request(app)
      .put(`/api/events/${id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send(validEvent());

    assert.equal(response.status, 404);
  });

  test('soft-deletes an existing event successfully', async () => {
    const event = await createStoredEvent();

    const response = await request(app)
      .delete(`/api/events/${event._id}`)
      .set('Authorization', `Bearer ${adminToken}`);

    assert.equal(response.status, 204);

    const stored = await Event.findById(event._id);

    assert.ok(stored);
    assert.equal(stored.deleted, true);

    const listing = await listEvents();

    assert.equal(listing.body.total, 0);
  });

  test('returns 404 when deleting nonexistent events', async () => {
    const id = new mongoose.Types.ObjectId();

    const response = await request(app)
      .delete(`/api/events/${id}`)
      .set('Authorization', `Bearer ${adminToken}`);

    assert.equal(response.status, 404);
  });

  test('adds seats to an existing event', async () => {
    const event = await createStoredEvent();

    const response = await request(app)
      .post(`/api/events/${event._id}/add-seats`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        seats: 50,
      });

    assert.equal(response.status, 200);
    assert.equal(response.body.totalSeats, 150);
    assert.equal(response.body.availableSeats, 150);

    const stored = await Event.findById(event._id);

    assert.equal(stored.totalSeats, 150);
    assert.equal(stored.availableSeats, 150);
  });

  test('rejects negative additional seat quantities', async () => {
    const event = await createStoredEvent();

    const response = await request(app)
      .post(`/api/events/${event._id}/add-seats`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        seats: -10,
      });

    assert.equal(response.status, 400);

    const stored = await Event.findById(event._id);

    assert.equal(stored.totalSeats, 100);
    assert.equal(stored.availableSeats, 100);
  });

  test('prevents exceeding maximum seating capacity', async () => {
    const event = await createStoredEvent({
      totalSeats: 1000000,
    });

    const response = await request(app)
      .post(`/api/events/${event._id}/add-seats`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        seats: 1,
      });

    assert.equal(response.status, 409);

    const stored = await Event.findById(event._id);

    assert.equal(stored.totalSeats, 1000000);
    assert.equal(stored.availableSeats, 1000000);
  });

  test('prevents adding seats to deleted events', async () => {
    const event = await createStoredEvent();

    await Event.findByIdAndUpdate(event._id, { deleted: true });

    const response = await request(app)
      .post(`/api/events/${event._id}/add-seats`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        seats: 10,
      });

    assert.equal(response.status, 409);

    const stored = await Event.findById(event._id);

    assert.equal(stored.totalSeats, 100);
  });
});

// ============================================================
// 8. API HEALTH AND ROUTING
// ============================================================

describe('API Health and Routing', () => {
  test('reports healthy API and database connectivity', async () => {
    const response = await request(app).get('/api/health');

    assert.equal(response.status, 200);
    assert.equal(response.body.status, 'success');
    assert.equal(response.body.database, 'connected');
  });

  test('returns 404 for unknown API routes', async () => {
    const response = await request(app).get('/api/nonexistent-route');

    assert.equal(response.status, 404);
    assert.equal(response.body.message, 'Not found');
  });
});
