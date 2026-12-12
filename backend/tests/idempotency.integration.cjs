const assert = require('node:assert/strict');
const { after, afterEach, before, beforeEach, test } = require('node:test');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const app = require('../src/app');
const { Booking, Event, User } = require('../src/models');
const { clearTestDB, closeTestDB, connectTestDB } = require('./setup');

let customer;

async function createCustomer(name) {
  const user = await User.create({
    name,
    email: `${name}@idempotency.example.test`,
    password: 'synthetic fixture hash',
  });

  return jwt.sign({ sub: String(user._id) }, process.env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: '5m',
  });
}

before(connectTestDB);
beforeEach(async () => {
  customer = await createCustomer('primary');
});
afterEach(clearTestDB);
after(closeTestDB);

function createEvent(code = 'IDEMPOTENT', capacity = 4) {
  return Event.create({
    code,
    name: 'Idempotency fixture',
    venue: 'Local test venue',
    category: 'Other',
    date: new Date(Date.now() + 86_400_000),
    price: 1999,
    totalSeats: capacity,
    availableSeats: capacity,
  });
}

function book(eventId, tickets, key, token = customer) {
  const booking = request(app)
    .post(`/api/events/${eventId}/book`)
    .set('Authorization', `Bearer ${token}`)
    .send({ tickets });

  return key === undefined ? booking : booking.set('Idempotency-Key', key);
}

async function assertSeats(eventId, available, records) {
  const [event, bookings] = await Promise.all([
    Event.findById(eventId).lean(),
    Booking.find({ event: eventId }).lean(),
  ]);
  const confirmedSeats = bookings.filter(({ status }) => status === 'confirmed')
    .reduce((sum, booking) => sum + booking.tickets, 0);

  assert.equal(event.availableSeats, available);
  assert.equal(bookings.length, records);
  assert.equal(event.availableSeats + confirmedSeats, event.totalSeats);
}

test('replays the same booking with the original price after the event sells out', async () => {
  const event = await createEvent('ONE', 1);
  const first = await book(event.id, 1, 'same-attempt').expect(201);
  await Event.updateOne({ _id: event._id }, { $set: { price: 2399 } });
  const replay = await book(event.id.toUpperCase(), 1, 'same-attempt').expect(200);
  const history = await request(app).get('/api/bookings/me').set('Authorization', `Bearer ${customer}`).expect(200);

  assert.deepEqual(replay.body, first.body);
  assert.equal(replay.body.ticketPrice, 1999);
  for (const payload of [first.body, replay.body, history.body[0]]) {
    assert.equal(Object.hasOwn(payload, 'idempotencyKey'), false);
    assert.equal(Object.hasOwn(payload, 'requestFingerprint'), false);
  }
  await assertSeats(event.id, 0, 1);
});

test('rejects malformed keys without reserving inventory', async () => {
  const event = await createEvent();
  for (const key of ['', 'contains whitespace', 'a'.repeat(129), 'first, second']) {
    const response = await book(event.id, 1, key).expect(400);
    assert.deepEqual(response.body, { message: 'Invalid idempotency key' });
  }
  await assertSeats(event.id, 4, 0);
});

test('rejects the same key with a different ticket quantity', async () => {
  const event = await createEvent();
  await book(event.id, 1, 'same-key').expect(201);
  const response = await book(event.id, 2, 'same-key').expect(409);

  assert.deepEqual(response.body, { message: 'Idempotency key already used for a different booking request' });
  await assertSeats(event.id, 3, 1);
});

test('concurrent identical requests create one booking and replay it', async () => {
  const event = await createEvent();
  const responses = await Promise.all(Array.from({ length: 6 }, () => book(event.id, 2, 'one-attempt')));

  assert.deepEqual(responses.map(({ status }) => status).sort(), [200, 200, 200, 200, 200, 201]);
  assert.equal(new Set(responses.map(({ body }) => body._id)).size, 1);
  await assertSeats(event.id, 2, 1);
});

test('concurrent use of a key on different events rolls back the losing reservation', async (t) => {
  const [first, second] = await Promise.all([createEvent('FIRST'), createEvent('SECOND')]);
  const create = Booking.create;
  const arrival = Promise.withResolvers();
  let attempts = 0;
  t.mock.method(Booking, 'create', async function (...args) {
    attempts += 1;
    if (attempts === 2) arrival.resolve();
    await arrival.promise;
    return create.apply(this, args);
  });

  const responses = await Promise.all([
    book(first.id, 2, 'conflicting').timeout({ deadline: 8000 }),
    book(second.id, 2, 'conflicting').timeout({ deadline: 8000 }),
  ]);

  assert.deepEqual(responses.map(({ status }) => status).sort(), [201, 409]);
  assert.equal(responses.find(({ status }) => status === 409).body.message,
    'Idempotency key already used for a different booking request');
  await assertSeats(first.id, responses[0].status === 201 ? 2 : 4, Number(responses[0].status === 201));
  await assertSeats(second.id, responses[1].status === 201 ? 2 : 4, Number(responses[1].status === 201));
});

test('a duplicate-key result after a missed replay lookup returns the persisted booking', async (t) => {
  const event = await createEvent();
  const first = await book(event.id, 1, 'existing-request').expect(201);
  const findOne = Booking.findOne;
  let lookups = 0;
  t.mock.method(Booking, 'findOne', function (filter) {
    lookups += 1;
    // Model a lookup that started before the winning booking was visible.
    return findOne.call(this, lookups === 1 ? { ...filter, status: 'cancelled' } : filter);
  });

  const replay = await book(event.id, 1, 'existing-request').expect(200);

  assert.equal(lookups, 2);
  assert.deepEqual(replay.body, first.body);
  await assertSeats(event.id, 3, 1);
});

test('different customers can use the same key independently', async () => {
  const event = await createEvent();
  const other = await createCustomer('secondary');
  const [first, second] = await Promise.all([
    book(event.id, 1, 'common-key', customer).expect(201),
    book(event.id, 1, 'common-key', other).expect(201),
  ]);

  assert.notEqual(first.body.user, second.body.user);
  assert.notEqual(first.body._id, second.body._id);
  await assertSeats(event.id, 2, 2);
});

test('can reuse a key after the first transaction fails and rolls back', async (t) => {
  const event = await createEvent();
  const create = Booking.create;
  let calls = 0;
  t.mock.method(Booking, 'create', function (...args) {
    calls += 1;
    if (calls === 1) throw new Error('Synthetic failure after inventory reservation');
    return create.apply(this, args);
  });

  await book(event.id, 2, 'retry-me').expect(500);
  await assertSeats(event.id, 4, 0);
  await book(event.id, 2, 'retry-me').expect(201);
  await assertSeats(event.id, 2, 1);
});

test('replaying a cancelled booking returns its current status without reopening it', async () => {
  const event = await createEvent();
  const first = await book(event.id, 1, 'prior-attempt').expect(201);
  await request(app).post(`/api/bookings/${first.body._id}/cancel`)
    .set('Authorization', `Bearer ${customer}`).expect(200);
  const replay = await book(event.id, 1, 'prior-attempt').expect(200);

  assert.equal(replay.body._id, first.body._id);
  assert.equal(replay.body.status, 'cancelled');
  await assertSeats(event.id, 4, 1);
});

test('preserves the behavior of requests without an idempotency key', async () => {
  const event = await createEvent();
  const first = await book(event.id, 1).expect(201);
  const second = await book(event.id, 1).expect(201);

  assert.notEqual(first.body._id, second.body._id);
  await assertSeats(event.id, 2, 2);
});
