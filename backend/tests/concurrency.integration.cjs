const assert = require('node:assert/strict');
const { after, afterEach, before, beforeEach, test } = require('node:test');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const request = require('supertest');
const app = require('../src/app');
const { Booking, Event, User } = require('../src/models');
const { clearTestDB, closeTestDB, connectTestDB } = require('./setup');

let customerToken;
let adminToken;

async function createToken(role) {
  const user = await User.create({
    name: 'Concurrency fixture',
    email: role + '@concurrency.example.test',
    password: 'synthetic fixture hash',
    role,
  });

  return jwt.sign({ sub: String(user._id) }, process.env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: '5m',
  });
}

before(connectTestDB);
beforeEach(async () => {
  [customerToken, adminToken] = await Promise.all([createToken('user'), createToken('admin')]);
});
afterEach(clearTestDB);
after(closeTestDB);

function createEvent(capacity) {
  return Event.create({
    code: 'RACE',
    name: 'Concurrency fixture',
    venue: 'Local test venue',
    category: 'Other',
    date: new Date(Date.now() + 86_400_000),
    price: 1499,
    totalSeats: capacity,
    availableSeats: capacity,
  });
}

function book(event, tickets) {
  return request(app)
    .post('/api/events/' + event._id + '/book')
    .set('Authorization', 'Bearer ' + customerToken)
    .send({ tickets });
}

function cancel(bookingId) {
  return request(app)
    .post('/api/bookings/' + bookingId + '/cancel')
    .set('Authorization', 'Bearer ' + customerToken);
}

function assertOutcomes(t, responses, expected) {
  const statuses = responses.map(({ status }) => status).sort();
  assert.deepEqual(statuses, expected);
  t.diagnostic('Observed statuses ' + statuses.join(', '));
}

async function assertInventory(eventId, expected) {
  const [stored, bookings] = await Promise.all([
    Event.findById(eventId).lean(),
    Booking.find({ event: eventId }).lean(),
  ]);
  const confirmed = bookings.filter(({ status }) => status === 'confirmed');
  const confirmedSeats = confirmed.reduce((total, { tickets }) => total + tickets, 0);

  assert.ok(stored.availableSeats >= 0 && stored.availableSeats <= stored.totalSeats);
  assert.equal(stored.availableSeats + confirmedSeats, stored.totalSeats);
  assert.equal(stored.availableSeats, expected.available);
  assert.equal(bookings.length, expected.records);
  assert.equal(confirmed.length, expected.confirmed);
}

test('one request can claim the last seat', async (t) => {
  const event = await createEvent(1);
  const responses = await Promise.all(Array.from({ length: 8 }, () => book(event, 1)));

  assertOutcomes(t, responses, [201, 409, 409, 409, 409, 409, 409, 409]);
  await assertInventory(event._id, { available: 0, records: 1, confirmed: 1 });
});

test('overlapping multi-ticket requests leave inventory below one full request', async (t) => {
  const event = await createEvent(5);
  const responses = await Promise.all(Array.from({ length: 4 }, () => book(event, 2)));

  assertOutcomes(t, responses, [201, 201, 409, 409]);
  await assertInventory(event._id, { available: 1, records: 2, confirmed: 2 });
});

test('concurrent cancellation of one booking restores the seats once', async (t) => {
  const event = await createEvent(4);
  const booking = await book(event, 3).expect(201);
  const responses = await Promise.all(Array.from({ length: 4 }, () => cancel(booking.body._id)));

  assertOutcomes(t, responses, [200, 409, 409, 409]);
  await assertInventory(event._id, { available: 4, records: 1, confirmed: 0 });
});

test('concurrent cancellation of different bookings restores both seat quantities', async (t) => {
  const event = await createEvent(4);
  const first = await book(event, 1).expect(201);
  const second = await book(event, 2).expect(201);
  const responses = await Promise.all([cancel(first.body._id), cancel(second.body._id)]);

  assertOutcomes(t, responses, [200, 200]);
  await assertInventory(event._id, { available: 4, records: 2, confirmed: 0 });
});

test('inventory stays consistent when a booking races a cancellation', async (t) => {
  const event = await createEvent(1);
  const original = await book(event, 1).expect(201);
  const [booking, cancellation] = await Promise.all([book(event, 1), cancel(original.body._id)]);

  assert.equal(cancellation.status, 200);
  assert.ok([201, 409].includes(booking.status));
  t.diagnostic('Booking status ' + booking.status + ', cancellation status ' + cancellation.status);
  const accepted = Number(booking.status === 201);
  await assertInventory(event._id, { available: 1 - accepted, records: 1 + accepted, confirmed: accepted });
});

test('a booking and an incompatible capacity update cannot both succeed', async (t) => {
  const event = await createEvent(3);
  const update = request(app)
    .put('/api/events/' + event._id)
    .set('Authorization', 'Bearer ' + adminToken)
    .send({
      code: event.code,
      name: event.name,
      venue: event.venue,
      category: event.category,
      date: event.date.toISOString(),
      price: event.price,
      totalSeats: 1,
    });
  const [booking, admin] = await Promise.all([book(event, 2), update]);

  assert.ok([201, 409].includes(booking.status));
  assert.equal(admin.status, booking.status === 201 ? 409 : 200);
  t.diagnostic('Booking status ' + booking.status + ', update status ' + admin.status);
  const accepted = Number(booking.status === 201);
  await assertInventory(event._id, { available: 1, records: accepted, confirmed: accepted });
});

test('a retried booking transaction deducts inventory once', async (t) => {
  const event = await createEvent(4);
  const create = Booking.create;
  let attemptCount = 0;
  t.mock.method(Booking, 'create', function (...args) {
    attemptCount += 1;
    if (attemptCount === 1) {
      const error = new mongoose.mongo.MongoServerError({ message: 'Synthetic write conflict', code: 112 });
      error.addErrorLabel('TransientTransactionError');
      throw error;
    }

    return create.apply(this, args);
  });

  const response = await book(event, 2).expect(201);

  assert.equal(attemptCount, 2);
  assert.equal(response.body.tickets, 2);
  t.diagnostic('Observed two transaction attempts and one accepted booking');
  await assertInventory(event._id, { available: 2, records: 1, confirmed: 1 });
});
