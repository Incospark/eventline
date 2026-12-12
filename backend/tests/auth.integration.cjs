// ============================================================
// EVENTLINE - AUTHENTICATION INTEGRATION TESTS
// ============================================================

const { describe, test, before, after, afterEach } = require('node:test');

const assert = require('node:assert/strict');

const request = require('supertest');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const { connectTestDB, clearTestDB, closeTestDB } = require('./setup');

const { User } = require('../src/models');

let app;

// ============================================================
// 1. TEST DATABASE LIFECYCLE
// ============================================================

before(async () => {
  await connectTestDB();

  app = require('../src/app');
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

const validUser = {
  name: 'Eventline Test User',
  email: 'customer@example.com',
  password: 'SecurePassword123!',
};

async function registerUser(overrides = {}) {
  return request(app)
    .post('/api/auth/register')
    .send({
      ...validUser,
      ...overrides,
    });
}

async function loginUser(overrides = {}) {
  return request(app)
    .post('/api/auth/login')
    .send({
      email: validUser.email,
      password: validUser.password,
      ...overrides,
    });
}

// ============================================================
// 3. USER REGISTRATION TESTS
// ============================================================

describe('User Registration', () => {
  test('registers a new customer successfully', async () => {
    const response = await registerUser();

    assert.equal(response.status, 201);
    assert.ok(response.body.token);
    assert.ok(response.body.user.id);

    assert.equal(response.body.user.name, validUser.name);

    assert.equal(response.body.user.email, validUser.email);

    assert.equal(response.body.user.role, 'user');
    assert.equal(await User.countDocuments(), 1);
  });

  test('rejects duplicate email registration', async () => {
    const first = await registerUser();

    assert.equal(first.status, 201);

    const response = await registerUser();

    assert.equal(response.status, 409);
    assert.equal(await User.countDocuments(), 1);
  });

  test('rejects duplicate emails with different capitalization', async () => {
    const first = await registerUser();

    assert.equal(first.status, 201);

    const response = await registerUser({
      email: 'CUSTOMER@EXAMPLE.COM',
    });

    assert.equal(response.status, 409);
    assert.equal(await User.countDocuments(), 1);
  });

  test('normalizes email addresses and trims names', async () => {
    const response = await registerUser({
      name: '  Eventline Customer  ',
      email: '  CUSTOMER@EXAMPLE.COM  ',
    });

    assert.equal(response.status, 201);

    assert.equal(response.body.user.name, 'Eventline Customer');

    assert.equal(response.body.user.email, 'customer@example.com');
  });

  test('rejects invalid email addresses', async () => {
    const response = await registerUser({
      email: 'invalid-email',
    });

    assert.equal(response.status, 400);
    assert.equal(await User.countDocuments(), 0);
  });

  test('rejects empty names', async () => {
    const response = await registerUser({
      name: '   ',
    });

    assert.equal(response.status, 400);
    assert.equal(await User.countDocuments(), 0);
  });

  test('rejects missing registration fields', async () => {
    const response = await request(app).post('/api/auth/register').send({});

    assert.equal(response.status, 400);
    assert.equal(await User.countDocuments(), 0);
  });

  test('rejects passwords shorter than eight characters', async () => {
    const response = await registerUser({
      password: '1234567',
    });

    assert.equal(response.status, 400);
    assert.equal(await User.countDocuments(), 0);
  });

  test('rejects passwords exceeding 72 bytes', async () => {
    const response = await registerUser({
      password: 'a'.repeat(73),
    });

    assert.equal(response.status, 400);
    assert.equal(await User.countDocuments(), 0);
  });

  test('rejects invalid password data types', async () => {
    const response = await registerUser({
      password: 123456789,
    });

    assert.equal(response.status, 400);
    assert.equal(await User.countDocuments(), 0);
  });

  test('rejects invalid name data types', async () => {
    const response = await registerUser({
      name: {
        invalid: true,
      },
    });

    assert.equal(response.status, 400);
    assert.equal(await User.countDocuments(), 0);
  });

  test('prevents admin privilege escalation during registration', async () => {
    const response = await registerUser({
      role: 'admin',
    });

    assert.equal(response.status, 201);
    assert.equal(response.body.user.role, 'user');

    const user = await User.findOne({
      email: validUser.email,
    });

    assert.equal(user.role, 'user');
  });
});

// ============================================================
// 4. PASSWORD SECURITY TESTS
// ============================================================

describe('Password Security', () => {
  test('stores a bcrypt hash instead of a plaintext password', async () => {
    const response = await registerUser();

    assert.equal(response.status, 201);

    const user = await User.findOne({
      email: validUser.email,
    }).select('+password');

    assert.ok(user);
    assert.ok(user.password);

    assert.notEqual(user.password, validUser.password);

    assert.equal(await bcrypt.compare(validUser.password, user.password), true);

    assert.equal(bcrypt.getRounds(user.password), 12);
  });

  test('does not expose passwords in registration responses', async () => {
    const response = await registerUser();

    assert.equal(response.status, 201);

    assert.equal(Object.hasOwn(response.body.user, 'password'), false);

    assert.equal(Object.hasOwn(response.body, 'password'), false);
  });

  test('excludes passwords from normal database queries', async () => {
    const response = await registerUser();

    assert.equal(response.status, 201);

    const user = await User.findOne({
      email: validUser.email,
    });

    assert.equal(user.password, undefined);
  });
});

// ============================================================
// 5. USER LOGIN TESTS
// ============================================================

describe('User Login', () => {
  test('logs in successfully with valid credentials', async () => {
    const registration = await registerUser();

    assert.equal(registration.status, 201);

    const response = await loginUser();

    assert.equal(response.status, 200);
    assert.ok(response.body.token);

    assert.equal(response.body.user.email, validUser.email);

    assert.equal(response.body.user.role, 'user');
  });

  test('supports case-insensitive email login', async () => {
    const registration = await registerUser();

    assert.equal(registration.status, 201);

    const response = await loginUser({
      email: 'CUSTOMER@EXAMPLE.COM',
    });

    assert.equal(response.status, 200);
    assert.ok(response.body.token);
  });

  test('rejects incorrect passwords', async () => {
    const registration = await registerUser();

    assert.equal(registration.status, 201);

    const response = await loginUser({
      password: 'WrongPassword123!',
    });

    assert.equal(response.status, 401);
    assert.equal(response.body.token, undefined);
  });

  test('rejects nonexistent user accounts', async () => {
    const response = await loginUser({
      email: 'unknown@example.com',
    });

    assert.equal(response.status, 401);
    assert.equal(response.body.token, undefined);
  });

  test('rejects invalid login email addresses', async () => {
    const response = await loginUser({
      email: 'invalid-email',
    });

    assert.equal(response.status, 400);
  });

  test('rejects missing login passwords', async () => {
    const registration = await registerUser();

    assert.equal(registration.status, 201);

    const response = await request(app).post('/api/auth/login').send({
      email: validUser.email,
    });

    assert.equal(response.status, 401);
  });

  test('does not expose passwords in login responses', async () => {
    const registration = await registerUser();

    assert.equal(registration.status, 201);

    const response = await loginUser();

    assert.equal(response.status, 200);

    assert.equal(Object.hasOwn(response.body.user, 'password'), false);

    assert.equal(Object.hasOwn(response.body, 'password'), false);
  });
});

// ============================================================
// 6. JWT AUTHENTICATION TESTS
// ============================================================

describe('JWT Authentication', () => {
  test('generates a valid signed JWT', async () => {
    const response = await registerUser();

    assert.equal(response.status, 201);

    const decoded = jwt.verify(response.body.token, process.env.JWT_SECRET);

    assert.equal(decoded.sub, response.body.user.id);

    assert.ok(decoded.iat);
    assert.ok(decoded.exp);
  });

  test('generates tokens with an eight-hour expiration', async () => {
    const response = await registerUser();

    assert.equal(response.status, 201);

    const decoded = jwt.verify(response.body.token, process.env.JWT_SECRET);

    assert.equal(decoded.exp - decoded.iat, 8 * 60 * 60);
  });

  test('allows authenticated access to booking history', async () => {
    const registration = await registerUser();

    assert.equal(registration.status, 201);

    const response = await request(app)
      .get('/api/bookings/me')
      .set('Authorization', `Bearer ${registration.body.token}`);

    assert.equal(response.status, 200);
    assert.ok(Array.isArray(response.body));
    assert.equal(response.body.length, 0);
  });

  test('rejects requests without authentication tokens', async () => {
    const response = await request(app).get('/api/bookings/me');

    assert.equal(response.status, 401);
  });

  test('rejects invalid authentication tokens', async () => {
    const response = await request(app)
      .get('/api/bookings/me')
      .set('Authorization', 'Bearer invalid-token');

    assert.equal(response.status, 401);
  });

  test('rejects expired authentication tokens', async () => {
    const registration = await registerUser();

    assert.equal(registration.status, 201);

    const expiredToken = jwt.sign(
      {
        sub: registration.body.user.id,
      },
      process.env.JWT_SECRET,
      {
        expiresIn: -60,
      }
    );

    const response = await request(app)
      .get('/api/bookings/me')
      .set('Authorization', `Bearer ${expiredToken}`);

    assert.equal(response.status, 401);
  });

  test('rejects tokens signed with an incorrect secret', async () => {
    const registration = await registerUser();

    assert.equal(registration.status, 201);

    const invalidToken = jwt.sign(
      {
        sub: registration.body.user.id,
      },
      'incorrect-secret-for-testing-only',
      {
        expiresIn: '1h',
      }
    );

    const response = await request(app)
      .get('/api/bookings/me')
      .set('Authorization', `Bearer ${invalidToken}`);

    assert.equal(response.status, 401);
  });

  test('rejects tokens belonging to nonexistent users', async () => {
    const token = jwt.sign(
      {
        sub: new mongoose.Types.ObjectId().toString(),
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
// 7. ROLE-BASED AUTHORIZATION TESTS
// ============================================================

describe('Role-Based Authorization', () => {
  test('rejects unauthenticated event creation', async () => {
    const response = await request(app).post('/api/events').send({});

    assert.equal(response.status, 401);
  });

  test('prevents regular customers from creating events', async () => {
    const registration = await registerUser();

    assert.equal(registration.status, 201);

    const response = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${registration.body.token}`)
      .send({});

    assert.equal(response.status, 403);
  });

  test('allows administrators to create valid events', async () => {
    const hashedPassword = await bcrypt.hash('AdminPassword123!', 12);

    const admin = await User.create({
      name: 'Test Administrator',
      email: 'admin@example.com',
      password: hashedPassword,
      role: 'admin',
    });

    const token = jwt.sign(
      {
        sub: admin._id.toString(),
      },
      process.env.JWT_SECRET,
      {
        expiresIn: '1h',
      }
    );

    const response = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${token}`)
      .send({
        code: 'AUTH-TEST-001',
        name: 'Authentication Test Event',
        venue: 'Test Convention Center',
        category: 'Conference',
        date: new Date(Date.now() + 86400000 * 30).toISOString(),
        price: 49900,
        totalSeats: 100,
      });

    assert.equal(response.status, 201);
    assert.equal(response.body.totalSeats, 100);
    assert.equal(response.body.availableSeats, 100);
  });
});
