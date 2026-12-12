const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const { after, afterEach, before, test } = require('node:test');
const bcrypt = require('bcryptjs');
const request = require('supertest');
const { User } = require('../src/models');
const { clearTestDB, closeTestDB, connectTestDB } = require('./setup');

let app;

before(async () => {
  await connectTestDB();
  app = require('../src/app');
});
afterEach(clearTestDB);
after(closeTestDB);

test('sends secure response headers and allows the configured booking preflight', async () => {
  const result = await request(app)
    .options('/api/events/fixture/book')
    .set('Origin', 'http://localhost:5173')
    .set('Access-Control-Request-Method', 'POST')
    .set('Access-Control-Request-Headers', 'authorization, content-type, idempotency-key')
    .expect(204);

  assert.equal(result.headers['access-control-allow-origin'], 'http://localhost:5173');
  assert.match(result.headers['access-control-allow-headers'], /Idempotency-Key/i);
  assert.match(result.headers.vary, /Origin/);
  assert.equal(result.headers['cache-control'], 'no-store');
  assert.equal(result.headers['x-content-type-options'], 'nosniff');
  assert.equal(result.headers['content-security-policy'], "frame-ancestors 'none'");
});

test('serves the public API without trusting an unrelated browser origin', async () => {
  const result = await request(app).get('/api/health').set('Origin', 'https://unrelated.example.test').expect(200);
  assert.equal(result.headers['access-control-allow-origin'], undefined);
  assert.match(result.headers.vary, /Origin/);
});

test('compares a password for both account outcomes and throttles repeated login failures', async (t) => {
  const account = await User.create({
    name: 'Security fixture',
    email: 'customer@security.example.test',
    password: await bcrypt.hash('Synthetic test password', 12),
  });
  const compare = t.mock.method(bcrypt, 'compare', async () => false);
  const login = (email) => request(app).post('/api/auth/login').send({ email, password: 'Synthetic wrong value' });

  const missing = await login('missing@security.example.test').expect(401);
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const email = attempt % 2 === 0 ? account.email : ` ${account.email.toUpperCase()} `;
    const existing = await login(email).expect(401);
    assert.deepEqual(existing.body, missing.body);
  }

  assert.equal(compare.mock.callCount(), 9);
  assert.equal(bcrypt.getRounds(compare.mock.calls[0].arguments[1]), 12);
  assert.equal(compare.mock.calls[1].arguments[1], account.password);
  const identityLimited = await login(account.email).expect(429);
  assert.deepEqual(identityLimited.body, { message: 'Too many authentication attempts' });
  assert.ok(Number(identityLimited.headers['retry-after']) > 0);
  assert.equal(compare.mock.callCount(), 9);

  for (let attempt = 0; attempt < 15; attempt += 1) {
    await login(`other-${attempt}@security.example.test`).expect(401);
  }
  await login('different@security.example.test').expect(429);
  assert.equal(compare.mock.callCount(), 24);
});

test('limits repeated registration submissions before password hashing', async () => {
  const register = () => request(app).post('/api/auth/register').send({ name: 'Fixture', password: null });
  for (let attempt = 0; attempt < 30; attempt += 1) {
    await register().expect(400);
  }

  const limited = await register().expect(429);

  assert.deepEqual(limited.body, { message: 'Too many authentication attempts' });
  assert.ok(Number(limited.headers['retry-after']) > 0);
  assert.equal(await User.countDocuments(), 0);
});

test('startup and seeding report configuration failures without database diagnostics', () => {
  const env = {
    SystemRoot: process.env.SystemRoot,
    PATH: process.env.PATH,
    MONGODB_URI: 'synthetic malformed MongoDB connection value',
    EVENTLINE_DATABASE_NAME: 'eventline_release_fixture',
    JWT_SECRET: 'synthetic test secret usable only in this fixture',
    ADMIN_EMAIL: 'admin@security.example.test',
    ADMIN_PASSWORD: 'Synthetic test password',
  };
  for (const [entry, expected] of [
    ['server.js', 'API startup failed. Check the database and server configuration.'],
    ['seed.js', 'Admin creation failed. Check the database and admin configuration.'],
  ]) {
    const result = spawnSync(process.execPath, [path.join(__dirname, '..', 'src', entry)], {
      cwd: __dirname,
      env,
      encoding: 'utf8',
      timeout: 10000,
      windowsHide: true,
    });

    assert.equal(result.error, undefined);
    assert.equal(result.status, 1);
    assert.equal(result.stderr.trim(), expected);
    assert.equal(result.stdout, '');
  }
});

test('production startup and admin seeding reject unsafe targets before connecting', () => {
  const env = {
    SystemRoot: process.env.SystemRoot,
    PATH: process.env.PATH,
    NODE_ENV: 'production',
    JWT_SECRET: 'synthetic test secret usable only in this fixture',
    ADMIN_EMAIL: 'admin@security.example.test',
    ADMIN_PASSWORD: 'Synthetic test password',
  };
  for (const entry of ['server.js', 'seed.js']) {
    for (const [actual, expected] of [
      ['eventline_demo', 'eventline_demo'],
      ['eventline_test', 'eventline_test'],
      ['eventline_release_fixture', 'different_database'],
      ['eventline_release_fixture', ''],
      ['', 'eventline_release_fixture'],
    ]) {
      const result = spawnSync(process.execPath, [path.join(__dirname, '..', 'src', entry)], {
        cwd: __dirname,
        env: {
          ...env,
          MONGODB_URI: `mongodb://127.0.0.1:1/${actual}`,
          EVENTLINE_DATABASE_NAME: expected,
        },
        encoding: 'utf8',
        timeout: 5000,
        windowsHide: true,
      });
      assert.equal(result.error, undefined);
      assert.equal(result.status, 1);
      assert.match(result.stderr, /^(API startup|Admin creation) failed\. Check the database and (server|admin) configuration\./);
      assert.equal(result.stdout, '');
    }
  }
});
