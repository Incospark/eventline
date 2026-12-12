const assert = require('node:assert/strict');
const { after, before, test } = require('node:test');
const SwaggerParser = require('@apidevtools/swagger-parser');
const request = require('supertest');
const spec = require('../openapi.json');
const app = require('../src/app');
const { Event } = require('../src/models');
const { closeTestDB, connectTestDB } = require('./setup');

before(connectTestDB);
after(closeTestDB);

test('validates the OpenAPI schema and matches every application operation', async () => {
  await SwaggerParser.validate(structuredClone(spec), { resolve: { external: false } });
  const routes = app._router.stack.flatMap(({ route }) => {
    if (!route || route.path === '/api/openapi.json') return [];
    const pathname = route.path.slice('/api'.length).replace(/:(\w+)/g, '{$1}');
    return Object.keys(route.methods).map((method) => `${method} ${pathname}`);
  });
  const methods = new Set(['get', 'put', 'post', 'delete', 'patch', 'head', 'options', 'trace']);
  const operations = Object.entries(spec.paths).flatMap(([pathname, item]) => {
    return Object.keys(item).filter((key) => methods.has(key)).map((method) => `${method} ${pathname}`);
  });
  assert.deepEqual(routes.sort(), operations.sort());
});

test('serves the specification and locally hosted Swagger UI', async () => {
  const response = await request(app).get('/api/openapi.json').expect(200);
  assert.deepEqual(response.body, spec);

  const html = await request(app).get('/api/docs/').expect(200).expect('Content-Type', /html/);
  assert.match(html.text, /Eventline API documentation/);
  assert.match(html.text, /swagger-ui-init\.js/);

  const config = await request(app).get('/api/docs/swagger-ui-init.js').expect(200);
  assert.match(config.text, /"validatorUrl": null/);
  assert.match(config.text, /"persistAuthorization": false/);
});

test('matches documented health, pagination, and invalid query responses', async () => {
  const health = await request(app).get('/api/health').expect(200);
  assert.equal(health.body.database, 'connected');
  assert.ok(spec.paths['/health'].get.responses[health.status]);

  const page = await request(app).get('/api/events/search?limit=5').expect(200);
  assert.deepEqual(page.body, { items: [], total: 0, page: 1, limit: 5 });
  assert.ok(spec.paths['/events/search'].get.responses[page.status]);

  const invalid = await request(app).get('/api/events?unsupported=1').expect(400);
  assert.deepEqual(invalid.body, { message: 'Unsupported query parameter' });
  assert.ok(spec.paths['/events'].get.responses[invalid.status]);
});

test('matches the documented booking, replay, history, and cancellation responses', async () => {
  const { body: { token } } = await request(app).post('/api/auth/register').send({
    name: 'API documentation fixture', email: 'demo@example.test', password: 'Synthetic fixture password',
  }).expect(201);
  const event = await Event.create({
    code: 'DOC-FIXTURE', name: 'API fixture', venue: 'Local venue', category: 'Other',
    date: new Date(Date.now() + 86_400_000), price: 199900, totalSeats: 2, availableSeats: 2,
  });
  const book = () => request(app).post(`/api/events/${event.id}/book`)
    .set('Authorization', `Bearer ${token}`).set('Idempotency-Key', 'demo-booking-attempt-1').send({ tickets: 2 });

  const created = await book().expect(201);
  const replay = await book().expect(200);
  assert.ok(spec.paths['/events/{id}/book'].post.responses[created.status]);
  assert.ok(spec.paths['/events/{id}/book'].post.responses[replay.status]);
  assert.deepEqual(replay.body, created.body);

  const history = await request(app).get('/api/bookings/me').set('Authorization', `Bearer ${token}`).expect(200);
  assert.equal(history.body[0].event._id, event.id);
  const cancelled = await request(app).post(`/api/bookings/${created.body._id}/cancel`)
    .set('Authorization', `Bearer ${token}`).expect(200);
  assert.equal(cancelled.body.status, 'cancelled');
});
