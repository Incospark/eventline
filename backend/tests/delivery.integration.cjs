const assert = require('node:assert/strict');
const path = require('node:path');
const { test } = require('node:test');
const request = require('supertest');
const { deliverFrontend } = require('../src/delivery');

const frontend = path.resolve(__dirname, '../../frontend');

test('serves the SPA entry on deep links with production security and cache headers', async () => {
  const result = await request(deliverFrontend(frontend)).get('/bookings').set('Accept', 'text/html').expect(200);
  assert.match(result.text, /<title>Eventline<\/title>/);
  assert.equal(result.headers['cache-control'], 'no-cache');
  assert.match(result.headers['content-security-policy'], /frame-ancestors 'none'/);
  assert.equal(result.headers['x-content-type-options'], 'nosniff');
});

test('keeps API errors and missing assets separate from the SPA fallback', async () => {
  const app = deliverFrontend(frontend);
  const api = await request(app).get('/api/missing').expect(404);
  assert.deepEqual(api.body, { message: 'Not found' });
  const health = await request(app).get('/api/health').expect(503);
  assert.equal(health.body.database, 'disconnected');
  await request(app).get('/images/missing.webp').expect(404);
  await request(app).get('/bookings').set('Accept', 'application/json').expect(404);
});

test('fails closed when the production frontend entry is absent', () => {
  assert.throws(() => deliverFrontend(path.join(frontend, 'missing-build-fixture')), { code: 'ENOENT' });
});
