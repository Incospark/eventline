// ============================================================
// EVENTLINE - ADVANCED AUTHORIZATION AND SECURITY TESTS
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
let secondCustomer;

let adminToken;
let customerToken;
let secondCustomerToken;

// ============================================================
// 1. DATABASE LIFECYCLE
// ============================================================

before(async () => {
  await connectTestDB();

  app = require('../src/app');

  passwordHash = await bcrypt.hash('SecurityTestPassword123!', 12);
});

beforeEach(async () => {
  administrator = await User.create({
    name: 'Security Test Administrator',
    email: 'admin@example.com',
    password: passwordHash,
    role: 'admin',
  });

  customer = await User.create({
    name: 'Security Test Customer',
    email: 'customer@example.com',
    password: passwordHash,
    role: 'user',
  });

  secondCustomer = await User.create({
    name: 'Second Security Test Customer',
    email: 'second@example.com',
    password: passwordHash,
    role: 'user',
  });

  adminToken = createToken(administrator);
  customerToken = createToken(customer);
  secondCustomerToken = createToken(secondCustomer);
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

function createToken(user, claims = {}, options = {}) {
  return jwt.sign(
    {
      sub: user._id.toString(),
      ...claims,
    },
    process.env.JWT_SECRET,
    {
      expiresIn: '1h',
      ...options,
    }
  );
}

function eventData(overrides = {}) {
  return {
    code: 'SECURITY-001',
    name: 'Eventline Security Conference',
    venue: 'New Delhi Convention Center',
    category: 'Conference',
    date: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    price: 49900,
    totalSeats: 100,
    ...overrides,
  };
}

async function createEvent(overrides = {}) {
  const response = await request(app)
    .post('/api/events')
    .set('Authorization', `Bearer ${adminToken}`)
    .send(eventData(overrides));

  assert.equal(response.status, 201, JSON.stringify(response.body));

  return response.body;
}

async function createBooking(eventId, tickets = 2, token = customerToken) {
  const response = await request(app)
    .post(`/api/events/${eventId}/book`)
    .set('Authorization', `Bearer ${token}`)
    .send({ tickets });

  assert.equal(response.status, 201, JSON.stringify(response.body));

  return response.body;
}

async function assertUnchangedEvent(eventId) {
  const stored = await Event.findById(eventId);

  assert.ok(stored);
  assert.equal(stored.totalSeats, 100);
  assert.equal(stored.availableSeats, 100);
  assert.equal(stored.deleted, false);

  assert.equal(stored.name, 'Eventline Security Conference');
}

// ============================================================
// 3. UNAUTHENTICATED ACCESS PROTECTION
// ============================================================

describe('Unauthenticated Access Protection', () => {
  test('rejects unauthenticated event modification', async () => {
    const event = await createEvent();

    const response = await request(app)
      .put(`/api/events/${event._id}`)
      .send(
        eventData({
          name: 'Unauthorized Update',
        })
      );

    assert.equal(response.status, 401);

    await assertUnchangedEvent(event._id);
  });

  test('rejects unauthenticated event deletion', async () => {
    const event = await createEvent();

    const response = await request(app).delete(`/api/events/${event._id}`);

    assert.equal(response.status, 401);

    await assertUnchangedEvent(event._id);
  });

  test('rejects unauthenticated seat allocation', async () => {
    const event = await createEvent();

    const response = await request(app).post(`/api/events/${event._id}/add-seats`).send({
      seats: 50,
    });

    assert.equal(response.status, 401);

    await assertUnchangedEvent(event._id);
  });

  test('rejects unauthenticated ticket booking', async () => {
    const event = await createEvent();

    const response = await request(app).post(`/api/events/${event._id}/book`).send({
      tickets: 5,
    });

    assert.equal(response.status, 401);

    assert.equal(await Booking.countDocuments(), 0);

    await assertUnchangedEvent(event._id);
  });

  test('rejects unauthenticated booking history access', async () => {
    const response = await request(app).get('/api/bookings/me');

    assert.equal(response.status, 401);
  });
});

// ============================================================
// 4. ROLE-BASED ACCESS CONTROL
// ============================================================

describe('Role-Based Access Control', () => {
  test('prevents customers from modifying events', async () => {
    const event = await createEvent();

    const response = await request(app)
      .put(`/api/events/${event._id}`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send(
        eventData({
          name: 'Unauthorized Update',
        })
      );

    assert.equal(response.status, 403);

    await assertUnchangedEvent(event._id);
  });

  test('prevents customers from deleting events', async () => {
    const event = await createEvent();

    const response = await request(app)
      .delete(`/api/events/${event._id}`)
      .set('Authorization', `Bearer ${customerToken}`);

    assert.equal(response.status, 403);

    await assertUnchangedEvent(event._id);
  });

  test('prevents customers from adding event seats', async () => {
    const event = await createEvent();

    const response = await request(app)
      .post(`/api/events/${event._id}/add-seats`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        seats: 500,
      });

    assert.equal(response.status, 403);

    await assertUnchangedEvent(event._id);
  });

  test('ignores administrator role claims inside customer JWTs', async () => {
    const token = createToken(customer, {
      role: 'admin',
    });

    const response = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${token}`)
      .send(eventData());

    assert.equal(response.status, 403);

    assert.equal(await Event.countDocuments(), 0);
  });

  test('revokes administrator privileges after account demotion', async () => {
    await User.findByIdAndUpdate(administrator._id, {
      role: 'user',
    });

    const response = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send(eventData());

    assert.equal(response.status, 403);

    assert.equal(await Event.countDocuments(), 0);
  });

  test('recognizes administrator privileges after account promotion', async () => {
    await User.findByIdAndUpdate(customer._id, {
      role: 'admin',
    });

    const response = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${customerToken}`)
      .send(eventData());

    assert.equal(response.status, 201);
  });

  test('rejects tokens belonging to deleted accounts', async () => {
    await User.deleteOne({
      _id: customer._id,
    });

    const response = await request(app)
      .get('/api/bookings/me')
      .set('Authorization', `Bearer ${customerToken}`);

    assert.equal(response.status, 401);
  });
});

// ============================================================
// 5. JWT SECURITY AND VALIDATION
// ============================================================

describe('JWT Security and Validation', () => {
  test('rejects JWTs with modified payloads', async () => {
    const parts = customerToken.split('.');

    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString());

    payload.sub = administrator._id.toString();

    parts[1] = Buffer.from(JSON.stringify(payload)).toString('base64url');

    const modifiedToken = parts.join('.');

    const response = await request(app)
      .get('/api/bookings/me')
      .set('Authorization', `Bearer ${modifiedToken}`);

    assert.equal(response.status, 401);
  });

  test('rejects JWTs signed with an incorrect secret', async () => {
    const token = jwt.sign(
      {
        sub: customer._id.toString(),
      },
      'incorrect-test-signing-secret',
      {
        expiresIn: '1h',
      }
    );

    const response = await request(app)
      .get('/api/bookings/me')
      .set('Authorization', `Bearer ${token}`);

    assert.equal(response.status, 401);
  });

  test('rejects unsigned JWTs', async () => {
    const header = Buffer.from(
      JSON.stringify({
        alg: 'none',
        typ: 'JWT',
      })
    ).toString('base64url');

    const payload = Buffer.from(
      JSON.stringify({
        sub: customer._id.toString(),
      })
    ).toString('base64url');

    const token = `${header}.${payload}.`;

    const response = await request(app)
      .get('/api/bookings/me')
      .set('Authorization', `Bearer ${token}`);

    assert.equal(response.status, 401);
  });

  test('rejects JWTs using algorithms other than HS256', async () => {
    const token = createToken(
      customer,
      {},
      {
        algorithm: 'HS384',
      }
    );

    const response = await request(app)
      .get('/api/bookings/me')
      .set('Authorization', `Bearer ${token}`);

    assert.equal(response.status, 401);
  });

  test('rejects expired JWTs', async () => {
    const token = createToken(
      customer,
      {},
      {
        expiresIn: -10,
      }
    );

    const response = await request(app)
      .get('/api/bookings/me')
      .set('Authorization', `Bearer ${token}`);

    assert.equal(response.status, 401);
  });

  test('rejects JWTs without a subject', async () => {
    const token = jwt.sign(
      {
        role: 'user',
      },
      process.env.JWT_SECRET,
      {
        expiresIn: '1h',
      }
    );

    const response = await request(app)
      .get('/api/bookings/me')
      .set('Authorization', `Bearer ${token}`);

    assert.equal(response.status, 401);
  });

  test('rejects JWTs containing malformed user IDs', async () => {
    const token = jwt.sign(
      {
        sub: 'invalid-mongodb-user-id',
      },
      process.env.JWT_SECRET,
      {
        expiresIn: '1h',
      }
    );

    const response = await request(app)
      .get('/api/bookings/me')
      .set('Authorization', `Bearer ${token}`);

    assert.equal(response.status, 401);
  });
});

// ============================================================
// 6. AUTHORIZATION HEADER VALIDATION
// ============================================================

describe('Authorization Header Validation', () => {
  test('rejects raw JWTs without the Bearer scheme', async () => {
    const response = await request(app).get('/api/bookings/me').set('Authorization', customerToken);

    assert.equal(response.status, 401);
  });

  test('rejects empty Bearer authentication tokens', async () => {
    const response = await request(app).get('/api/bookings/me').set('Authorization', 'Bearer');

    assert.equal(response.status, 401);
  });

  test('rejects unsupported authentication schemes', async () => {
    const response = await request(app)
      .get('/api/bookings/me')
      .set('Authorization', `Basic ${customerToken}`);

    assert.equal(response.status, 401);
  });

  test('rejects malformed Bearer tokens', async () => {
    const response = await request(app)
      .get('/api/bookings/me')
      .set('Authorization', 'Bearer invalid.token.value');

    assert.equal(response.status, 401);
  });

  test('accepts valid Bearer authentication', async () => {
    const response = await request(app)
      .get('/api/bookings/me')
      .set('Authorization', `Bearer ${customerToken}`);

    assert.equal(response.status, 200);
  });
});

// ============================================================
// 7. BOOKING OWNERSHIP AND PRIVACY
// ============================================================

describe('Booking Ownership and Privacy', () => {
  test('isolates booking history between customer accounts', async () => {
    const event = await createEvent();

    const firstBooking = await createBooking(event._id, 2, customerToken);

    const secondBooking = await createBooking(event._id, 5, secondCustomerToken);

    const firstResponse = await request(app)
      .get('/api/bookings/me')
      .set('Authorization', `Bearer ${customerToken}`);

    const secondResponse = await request(app)
      .get('/api/bookings/me')
      .set('Authorization', `Bearer ${secondCustomerToken}`);

    assert.equal(firstResponse.status, 200);
    assert.equal(secondResponse.status, 200);

    assert.equal(firstResponse.body.length, 1);
    assert.equal(secondResponse.body.length, 1);

    assert.equal(firstResponse.body[0]._id, firstBooking._id);

    assert.equal(secondResponse.body[0]._id, secondBooking._id);
  });

  test('prevents cross-account booking cancellation', async () => {
    const event = await createEvent();

    const booking = await createBooking(event._id, 5);

    const response = await request(app)
      .post(`/api/bookings/${booking._id}/cancel`)
      .set('Authorization', `Bearer ${secondCustomerToken}`);

    assert.equal(response.status, 409);

    const storedBooking = await Booking.findById(booking._id);

    const storedEvent = await Event.findById(event._id);

    assert.equal(storedBooking.status, 'confirmed');

    assert.equal(storedEvent.availableSeats, 95);
  });

  test('prevents administrators from cancelling customer bookings through customer routes', async () => {
    const event = await createEvent();

    const booking = await createBooking(event._id, 3);

    const response = await request(app)
      .post(`/api/bookings/${booking._id}/cancel`)
      .set('Authorization', `Bearer ${adminToken}`);

    assert.equal(response.status, 409);

    const stored = await Booking.findById(booking._id);

    assert.equal(stored.status, 'confirmed');
  });
});

// ============================================================
// 8. MASS ASSIGNMENT AND DATA MANIPULATION
// ============================================================

describe('Mass Assignment Protection', () => {
  test('prevents administrator privilege escalation during registration', async () => {
    const response = await request(app).post('/api/auth/register').send({
      name: 'Privilege Escalation Test',
      email: 'escalation@example.com',
      password: 'SecurePassword123!',
      role: 'admin',
      isAdmin: true,
    });

    assert.equal(response.status, 201);
    assert.equal(response.body.user.role, 'user');

    const stored = await User.findOne({
      email: 'escalation@example.com',
    });

    assert.equal(stored.role, 'user');
  });

  test('ignores unauthorized inventory fields during event creation', async () => {
    const response = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send(
        eventData({
          availableSeats: 999999,
          deleted: true,
        })
      );

    assert.equal(response.status, 201);
    assert.equal(response.body.totalSeats, 100);
    assert.equal(response.body.availableSeats, 100);
    assert.equal(response.body.deleted, false);

    await assertUnchangedEvent(response.body._id);
  });

  test('ignores unauthorized inventory fields during event updates', async () => {
    const event = await createEvent();

    await createBooking(event._id, 10);

    const response = await request(app)
      .put(`/api/events/${event._id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send(
        eventData({
          date: event.date,
          availableSeats: 999999,
          deleted: true,
        })
      );

    assert.equal(response.status, 200);
    assert.equal(response.body.availableSeats, 90);
    assert.equal(response.body.deleted, false);

    const stored = await Event.findById(event._id);

    assert.equal(stored.availableSeats, 90);
    assert.equal(stored.deleted, false);
  });

  test('ignores manipulated booking ownership and pricing fields', async () => {
    const event = await createEvent();

    const response = await request(app)
      .post(`/api/events/${event._id}/book`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        tickets: 3,
        user: secondCustomer._id.toString(),
        ticketPrice: 1,
        totalPrice: 1,
        status: 'cancelled',
      });

    assert.equal(response.status, 201);

    assert.equal(response.body.user, customer._id.toString());

    assert.equal(response.body.ticketPrice, 49900);
    assert.equal(response.body.totalPrice, 149700);
    assert.equal(response.body.status, 'confirmed');

    const stored = await Event.findById(event._id);

    assert.equal(stored.availableSeats, 97);
  });
});

// ============================================================
// 9. PUBLIC ACCESS AND RESPONSE SECURITY
// ============================================================

describe('Public Access and Response Security', () => {
  test('allows public event discovery without authentication', async () => {
    await createEvent();

    const response = await request(app).get('/api/events');

    assert.equal(response.status, 200);
    assert.equal(response.body.items.length, 1);
  });

  test('does not expose the Express technology header', async () => {
    const response = await request(app).get('/api/health');

    assert.equal(response.status, 200);

    assert.equal(response.headers['x-powered-by'], undefined);
  });
});

// ============================================================
// 10. ADVANCED JWT EDGE CASES
// ============================================================

describe('Advanced JWT Edge Cases', () => {
  test('rejects signed JWTs without an expiration claim', async () => {
    const token = jwt.sign(
      {
        sub: customer._id.toString(),
      },
      process.env.JWT_SECRET,
      {
        algorithm: 'HS256',
      }
    );

    const decoded = jwt.decode(token);

    assert.equal(decoded.exp, undefined);

    const response = await request(app)
      .get('/api/bookings/me')
      .set('Authorization', `Bearer ${token}`);

    assert.equal(response.status, 401);

    assert.equal(response.body.message, 'Authentication required');
  });

  test('rejects JWTs that are not yet active', async () => {
    const token = jwt.sign(
      {
        sub: customer._id.toString(),
      },
      process.env.JWT_SECRET,
      {
        algorithm: 'HS256',
        notBefore: '10m',
        expiresIn: '1h',
      }
    );

    const response = await request(app)
      .get('/api/bookings/me')
      .set('Authorization', `Bearer ${token}`);

    assert.equal(response.status, 401);
  });

  test('rejects JWTs containing numeric subjects', async () => {
    const token = jwt.sign(
      {
        sub: 123456,
      },
      process.env.JWT_SECRET,
      {
        algorithm: 'HS256',
        expiresIn: '1h',
      }
    );

    const response = await request(app)
      .get('/api/bookings/me')
      .set('Authorization', `Bearer ${token}`);

    assert.equal(response.status, 401);
  });

  test('rejects JWTs containing object subjects', async () => {
    const token = jwt.sign(
      {
        sub: {
          id: customer._id.toString(),
        },
      },
      process.env.JWT_SECRET,
      {
        algorithm: 'HS256',
        expiresIn: '1h',
      }
    );

    const response = await request(app)
      .get('/api/bookings/me')
      .set('Authorization', `Bearer ${token}`);

    assert.equal(response.status, 401);
  });

  test('rejects JWTs containing empty subjects', async () => {
    const token = jwt.sign(
      {
        sub: '',
      },
      process.env.JWT_SECRET,
      {
        algorithm: 'HS256',
        expiresIn: '1h',
      }
    );

    const response = await request(app)
      .get('/api/bookings/me')
      .set('Authorization', `Bearer ${token}`);

    assert.equal(response.status, 401);
  });

  test('rejects signed JWTs containing string payloads', async () => {
    const token = jwt.sign('invalid-payload', process.env.JWT_SECRET, {
      algorithm: 'HS256',
    });

    const response = await request(app)
      .get('/api/bookings/me')
      .set('Authorization', `Bearer ${token}`);

    assert.equal(response.status, 401);
  });

  test('accepts lowercase bearer authentication schemes', async () => {
    const response = await request(app)
      .get('/api/bookings/me')
      .set('Authorization', `bearer ${customerToken}`);

    assert.equal(response.status, 200);
  });

  test('accepts uppercase BEARER authentication schemes', async () => {
    const response = await request(app)
      .get('/api/bookings/me')
      .set('Authorization', `BEARER ${customerToken}`);

    assert.equal(response.status, 200);
  });

  test('accepts multiple spaces after the Bearer scheme', async () => {
    const response = await request(app)
      .get('/api/bookings/me')
      .set('Authorization', `Bearer   ${customerToken}`);

    assert.equal(response.status, 200);
  });

  test('rejects authorization headers containing additional tokens', async () => {
    const response = await request(app)
      .get('/api/bookings/me')
      .set('Authorization', `Bearer ${customerToken} ${secondCustomerToken}`);

    assert.equal(response.status, 401);
  });

  test('rejects authorization headers without scheme separation', async () => {
    const response = await request(app)
      .get('/api/bookings/me')
      .set('Authorization', `Bearer${customerToken}`);

    assert.equal(response.status, 401);
  });

  test('rejects JWTs signed using HS512', async () => {
    const token = jwt.sign(
      {
        sub: customer._id.toString(),
      },
      process.env.JWT_SECRET,
      {
        algorithm: 'HS512',
        expiresIn: '1h',
      }
    );

    const response = await request(app)
      .get('/api/bookings/me')
      .set('Authorization', `Bearer ${token}`);

    assert.equal(response.status, 401);
  });

  test('generates registration tokens using HS256', async () => {
    const response = await request(app).post('/api/auth/register').send({
      name: 'JWT Algorithm Test',
      email: 'jwt-algorithm@example.com',
      password: 'SecurePassword123!',
    });

    assert.equal(response.status, 201);

    const decoded = jwt.decode(response.body.token, {
      complete: true,
    });

    assert.ok(decoded);
    assert.equal(decoded.header.alg, 'HS256');

    const verified = jwt.verify(response.body.token, process.env.JWT_SECRET, {
      algorithms: ['HS256'],
    });

    assert.equal(verified.sub, response.body.user.id);

    assert.equal(verified.exp - verified.iat, 8 * 60 * 60);
  });

  test('generates login tokens using HS256', async () => {
    const response = await request(app).post('/api/auth/login').send({
      email: 'customer@example.com',
      password: 'SecurityTestPassword123!',
    });

    assert.equal(response.status, 200);

    const decoded = jwt.decode(response.body.token, {
      complete: true,
    });

    assert.ok(decoded);
    assert.equal(decoded.header.alg, 'HS256');

    const verified = jwt.verify(response.body.token, process.env.JWT_SECRET, {
      algorithms: ['HS256'],
    });

    assert.equal(verified.sub, customer._id.toString());

    assert.equal(verified.exp - verified.iat, 8 * 60 * 60);
  });
});
