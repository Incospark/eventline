// ============================================================
// EVENTLINE - BOOKING AND TRANSACTION INTEGRATION TESTS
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

let admin;
let customer;
let secondCustomer;

let adminToken;
let customerToken;
let secondCustomerToken;

const DAY = 24 * 60 * 60 * 1000;

// ============================================================
// 1. TEST DATABASE LIFECYCLE
// ============================================================

before(async () => {
  await connectTestDB();

  app = require('../src/app');

  passwordHash = await bcrypt.hash('TestPassword123!', 12);
});

beforeEach(async () => {
  admin = await User.create({
    name: 'Test Administrator',
    email: 'admin@example.com',
    password: passwordHash,
    role: 'admin',
  });

  customer = await User.create({
    name: 'First Customer',
    email: 'customer@example.com',
    password: passwordHash,
    role: 'user',
  });

  secondCustomer = await User.create({
    name: 'Second Customer',
    email: 'second@example.com',
    password: passwordHash,
    role: 'user',
  });

  adminToken = generateToken(admin);
  customerToken = generateToken(customer);
  secondCustomerToken = generateToken(secondCustomer);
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

function generateToken(user) {
  return jwt.sign(
    {
      sub: user._id.toString(),
    },
    process.env.JWT_SECRET,
    {
      expiresIn: '1h',
    }
  );
}

function futureDate(days = 30) {
  return new Date(Date.now() + days * DAY).toISOString();
}

async function createEvent(overrides = {}) {
  const response = await request(app)
    .post('/api/events')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      code: 'BOOKING-001',
      name: 'Eventline Technology Summit',
      venue: 'New Delhi Convention Center',
      category: 'Conference',
      date: futureDate(),
      price: 49900,
      totalSeats: 100,
      ...overrides,
    });

  assert.equal(response.status, 201, JSON.stringify(response.body));

  return response.body;
}

async function bookTickets(eventId, tickets, token = customerToken) {
  return request(app)
    .post(`/api/events/${eventId}/book`)
    .set('Authorization', `Bearer ${token}`)
    .send({ tickets });
}

async function createBooking(eventId, tickets = 1, token = customerToken) {
  const response = await bookTickets(eventId, tickets, token);

  assert.equal(response.status, 201, JSON.stringify(response.body));

  return response.body;
}

async function cancelBooking(bookingId, token = customerToken) {
  return request(app)
    .post(`/api/bookings/${bookingId}/cancel`)
    .set('Authorization', `Bearer ${token}`);
}

async function getBookings(token = customerToken) {
  return request(app).get('/api/bookings/me').set('Authorization', `Bearer ${token}`);
}

async function updateEvent(event, overrides = {}) {
  return request(app)
    .put(`/api/events/${event._id}`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      code: event.code,
      name: event.name,
      venue: event.venue,
      category: event.category,
      date: event.date,
      price: event.price,
      totalSeats: event.totalSeats,
      ...overrides,
    });
}

async function assertInventory(eventId) {
  const event = await Event.findById(eventId);

  assert.ok(event);

  const confirmedBookings = await Booking.find({
    event: eventId,
    status: 'confirmed',
  });

  const bookedSeats = confirmedBookings.reduce((total, booking) => total + booking.tickets, 0);

  assert.equal(event.availableSeats + bookedSeats, event.totalSeats);

  assert.ok(event.availableSeats >= 0);

  assert.ok(event.availableSeats <= event.totalSeats);
}

// ============================================================
// 3. SUCCESSFUL TICKET BOOKING
// ============================================================

describe('Successful Ticket Booking', () => {
  test('books a single ticket successfully', async () => {
    const event = await createEvent();

    const booking = await createBooking(event._id, 1);

    assert.ok(booking._id);
    assert.equal(booking.tickets, 1);
    assert.equal(booking.status, 'confirmed');
    assert.equal(booking.event, event._id);

    await assertInventory(event._id);
  });

  test('books multiple tickets successfully', async () => {
    const event = await createEvent();

    const booking = await createBooking(event._id, 5);

    assert.equal(booking.tickets, 5);
    assert.equal(booking.status, 'confirmed');

    await assertInventory(event._id);
  });

  test('deducts the correct number of available seats', async () => {
    const event = await createEvent();

    await createBooking(event._id, 7);

    const stored = await Event.findById(event._id);

    assert.equal(stored.totalSeats, 100);
    assert.equal(stored.availableSeats, 93);

    await assertInventory(event._id);
  });

  test('calculates the correct total booking price', async () => {
    const event = await createEvent({
      price: 49900,
    });

    const booking = await createBooking(event._id, 4);

    assert.equal(booking.ticketPrice, 49900);
    assert.equal(booking.totalPrice, 199600);
  });

  test('assigns booking ownership to the authenticated customer', async () => {
    const event = await createEvent();

    const booking = await createBooking(event._id, 2);

    assert.equal(booking.user, customer._id.toString());

    const stored = await Booking.findById(booking._id);

    assert.equal(stored.user.toString(), customer._id.toString());
  });

  test('stores a confirmed booking in the database', async () => {
    const event = await createEvent();

    const booking = await createBooking(event._id, 3);

    const stored = await Booking.findById(booking._id);

    assert.ok(stored);
    assert.equal(stored.status, 'confirmed');
    assert.equal(stored.tickets, 3);
    assert.equal(await Booking.countDocuments(), 1);
  });
});

// ============================================================
// 4. TICKET QUANTITY VALIDATION
// ============================================================

describe('Ticket Quantity Validation', () => {
  const invalidQuantities = [
    ['zero', 0],
    ['negative', -5],
    ['fractional', 1.5],
    ['string', '2'],
    ['null', null],
    ['boolean', true],
    ['above maximum', 1000001],
  ];

  for (const [label, quantity] of invalidQuantities) {
    test(`rejects ${label} ticket quantities`, async () => {
      const event = await createEvent();

      const response = await bookTickets(event._id, quantity);

      assert.equal(response.status, 400);

      assert.equal(await Booking.countDocuments(), 0);

      const stored = await Event.findById(event._id);

      assert.equal(stored.availableSeats, 100);

      await assertInventory(event._id);
    });
  }
});

// ============================================================
// 5. EVENT AVAILABILITY PROTECTION
// ============================================================

describe('Event Availability Protection', () => {
  test('allows booking the last available seat', async () => {
    const event = await createEvent({
      totalSeats: 1,
    });

    await createBooking(event._id, 1);

    const stored = await Event.findById(event._id);

    assert.equal(stored.availableSeats, 0);

    await assertInventory(event._id);
  });

  test('rejects bookings exceeding available seats', async () => {
    const event = await createEvent({
      totalSeats: 5,
    });

    const response = await bookTickets(event._id, 6);

    assert.equal(response.status, 409);
    assert.equal(await Booking.countDocuments(), 0);

    const stored = await Event.findById(event._id);

    assert.equal(stored.availableSeats, 5);
  });

  test('prevents booking sold-out events', async () => {
    const event = await createEvent({
      totalSeats: 2,
    });

    await createBooking(event._id, 2);

    const response = await bookTickets(event._id, 1, secondCustomerToken);

    assert.equal(response.status, 409);
    assert.equal(await Booking.countDocuments(), 1);

    await assertInventory(event._id);
  });

  test('prevents booking past events', async () => {
    const event = await createEvent();

    await Event.findByIdAndUpdate(event._id, {
      date: futureDate(-1),
    });

    const response = await bookTickets(event._id, 1);

    assert.equal(response.status, 409);
    assert.equal(await Booking.countDocuments(), 0);

    await assertInventory(event._id);
  });

  test('prevents booking deleted events', async () => {
    const event = await createEvent();

    await Event.findByIdAndUpdate(event._id, {
      deleted: true,
    });

    const response = await bookTickets(event._id, 1);

    assert.equal(response.status, 409);
    assert.equal(await Booking.countDocuments(), 0);

    await assertInventory(event._id);
  });

  test('rejects bookings for nonexistent events', async () => {
    const id = new mongoose.Types.ObjectId();

    const response = await bookTickets(id, 1);

    assert.equal(response.status, 409);
    assert.equal(await Booking.countDocuments(), 0);
  });
});

// ============================================================
// 6. BOOKING HISTORY AND PRIVACY
// ============================================================

describe('Booking History and Privacy', () => {
  test('returns an empty booking history for new customers', async () => {
    const response = await getBookings();

    assert.equal(response.status, 200);
    assert.deepEqual(response.body, []);
  });

  test('returns customer booking history', async () => {
    const event = await createEvent();

    await createBooking(event._id, 2);

    const response = await getBookings();

    assert.equal(response.status, 200);
    assert.equal(response.body.length, 1);
    assert.equal(response.body[0].tickets, 2);
  });

  test('populates event information in booking history', async () => {
    const event = await createEvent();

    await createBooking(event._id, 2);

    const response = await getBookings();

    assert.equal(response.status, 200);

    assert.equal(response.body[0].event._id, event._id);

    assert.equal(response.body[0].event.name, event.name);
  });

  test('prevents customers from viewing other customers bookings', async () => {
    const event = await createEvent();

    await createBooking(event._id, 2);

    await createBooking(event._id, 5, secondCustomerToken);

    const first = await getBookings(customerToken);

    const second = await getBookings(secondCustomerToken);

    assert.equal(first.status, 200);
    assert.equal(second.status, 200);

    assert.equal(first.body.length, 1);
    assert.equal(second.body.length, 1);

    assert.equal(first.body[0].tickets, 2);
    assert.equal(second.body[0].tickets, 5);
  });

  test('includes cancelled bookings in booking history', async () => {
    const event = await createEvent();

    const booking = await createBooking(event._id, 2);

    const cancellation = await cancelBooking(booking._id);

    assert.equal(cancellation.status, 200);

    const response = await getBookings();

    assert.equal(response.status, 200);
    assert.equal(response.body.length, 1);
    assert.equal(response.body[0].status, 'cancelled');
  });
});

// ============================================================
// 7. BOOKING CANCELLATION
// ============================================================

describe('Booking Cancellation', () => {
  test('cancels a confirmed booking successfully', async () => {
    const event = await createEvent();

    const booking = await createBooking(event._id, 3);

    const response = await cancelBooking(booking._id);

    assert.equal(response.status, 200);
    assert.equal(response.body.status, 'cancelled');

    const stored = await Booking.findById(booking._id);

    assert.equal(stored.status, 'cancelled');
  });

  test('restores the correct number of reserved seats', async () => {
    const event = await createEvent();

    const booking = await createBooking(event._id, 10);

    const before = await Event.findById(event._id);

    assert.equal(before.availableSeats, 90);

    const response = await cancelBooking(booking._id);

    assert.equal(response.status, 200);

    const after = await Event.findById(event._id);

    assert.equal(after.availableSeats, 100);

    await assertInventory(event._id);
  });

  test('prevents cancelling the same booking twice', async () => {
    const event = await createEvent();

    const booking = await createBooking(event._id, 4);

    const first = await cancelBooking(booking._id);
    const second = await cancelBooking(booking._id);

    assert.equal(first.status, 200);
    assert.equal(second.status, 409);

    const stored = await Event.findById(event._id);

    assert.equal(stored.availableSeats, 100);

    await assertInventory(event._id);
  });

  test('prevents customers from cancelling another customers booking', async () => {
    const event = await createEvent();

    const booking = await createBooking(event._id, 5);

    const response = await cancelBooking(booking._id, secondCustomerToken);

    assert.equal(response.status, 409);

    const stored = await Booking.findById(booking._id);

    assert.equal(stored.status, 'confirmed');

    await assertInventory(event._id);
  });

  test('rejects cancellation of nonexistent bookings', async () => {
    const id = new mongoose.Types.ObjectId();

    const response = await cancelBooking(id);

    assert.equal(response.status, 409);
  });

  test('rejects malformed booking IDs', async () => {
    const response = await cancelBooking('invalid-booking-id');

    assert.equal(response.status, 400);
  });

  test('rejects cancellation without authentication', async () => {
    const event = await createEvent();

    const booking = await createBooking(event._id, 2);

    const response = await request(app).post(`/api/bookings/${booking._id}/cancel`);

    assert.equal(response.status, 401);

    await assertInventory(event._id);
  });

  test('allows restored seats to be booked again', async () => {
    const event = await createEvent({
      totalSeats: 5,
    });

    const booking = await createBooking(event._id, 5);

    const response = await cancelBooking(booking._id);

    assert.equal(response.status, 200);

    await createBooking(event._id, 5, secondCustomerToken);

    const stored = await Event.findById(event._id);

    assert.equal(stored.availableSeats, 0);

    await assertInventory(event._id);
  });
});

// ============================================================
// 8. TRANSACTION ROLLBACK AND INTEGRITY
// ============================================================

describe('Transaction Rollback and Integrity', () => {
  test('rolls back cancellation when the event has started', async () => {
    const event = await createEvent();

    const booking = await createBooking(event._id, 5);

    await Event.findByIdAndUpdate(event._id, {
      date: futureDate(-1),
    });

    const response = await cancelBooking(booking._id);

    assert.equal(response.status, 409);

    const storedBooking = await Booking.findById(booking._id);

    const storedEvent = await Event.findById(event._id);

    assert.equal(storedBooking.status, 'confirmed');
    assert.equal(storedEvent.availableSeats, 95);

    await assertInventory(event._id);
  });

  test('rolls back cancellation when the event is deleted', async () => {
    const event = await createEvent();

    const booking = await createBooking(event._id, 4);

    await Event.findByIdAndUpdate(event._id, {
      deleted: true,
    });

    const response = await cancelBooking(booking._id);

    assert.equal(response.status, 409);

    const stored = await Booking.findById(booking._id);

    assert.equal(stored.status, 'confirmed');

    await assertInventory(event._id);
  });

  test('rolls back cancellation when the associated event is missing', async () => {
    const event = await createEvent();

    const booking = await createBooking(event._id, 3);

    await Event.deleteOne({
      _id: event._id,
    });

    const response = await cancelBooking(booking._id);

    assert.equal(response.status, 409);

    const stored = await Booking.findById(booking._id);

    assert.equal(stored.status, 'confirmed');
  });

  test('rolls back seat deduction when booking creation fails', async () => {
    const event = await createEvent();

    const originalCreate = Booking.create;

    try {
      Booking.create = async () => {
        throw new Error('Simulated booking creation failure');
      };

      const response = await bookTickets(event._id, 5);

      assert.equal(response.status, 500);

      assert.equal(response.body.message, 'Internal server error');
    } finally {
      Booking.create = originalCreate;
    }

    const stored = await Event.findById(event._id);

    assert.equal(stored.availableSeats, 100);
    assert.equal(await Booking.countDocuments(), 0);

    await assertInventory(event._id);
  });

  test('preserves inventory when seat restoration fails unexpectedly', async () => {
    const event = await createEvent();

    const booking = await createBooking(event._id, 5);

    const originalUpdate = Event.findOneAndUpdate;

    try {
      Event.findOneAndUpdate = async () => {
        throw new Error('Simulated seat restoration failure');
      };

      const response = await cancelBooking(booking._id);

      assert.equal(response.status, 500);
    } finally {
      Event.findOneAndUpdate = originalUpdate;
    }

    const storedBooking = await Booking.findById(booking._id);

    const storedEvent = await Event.findById(event._id);

    assert.equal(storedBooking.status, 'confirmed');
    assert.equal(storedEvent.availableSeats, 95);

    await assertInventory(event._id);
  });
});

// ============================================================
// 9. BOOKING-DEPENDENT ADMIN RESTRICTIONS
// ============================================================

describe('Booking-Dependent Admin Restrictions', () => {
  test('prevents deletion of events with confirmed bookings', async () => {
    const event = await createEvent();

    await createBooking(event._id, 5);

    const response = await request(app)
      .delete(`/api/events/${event._id}`)
      .set('Authorization', `Bearer ${adminToken}`);

    assert.equal(response.status, 409);

    const stored = await Event.findById(event._id);

    assert.equal(stored.deleted, false);

    await assertInventory(event._id);
  });

  test('prevents capacity reduction below confirmed ticket count', async () => {
    const event = await createEvent();

    await createBooking(event._id, 20);

    const response = await updateEvent(event, {
      totalSeats: 19,
    });

    assert.equal(response.status, 409);

    const stored = await Event.findById(event._id);

    assert.equal(stored.totalSeats, 100);
    assert.equal(stored.availableSeats, 80);

    await assertInventory(event._id);
  });

  test('prevents changing event dates when confirmed bookings exist', async () => {
    const event = await createEvent();

    await createBooking(event._id, 5);

    const response = await updateEvent(event, {
      date: futureDate(60),
    });

    assert.equal(response.status, 409);

    const stored = await Event.findById(event._id);

    assert.equal(stored.date.toISOString(), event.date);
  });

  test('allows capacity increases while preserving confirmed bookings', async () => {
    const event = await createEvent();

    await createBooking(event._id, 20);

    const response = await updateEvent(event, {
      totalSeats: 150,
    });

    assert.equal(response.status, 200);
    assert.equal(response.body.totalSeats, 150);
    assert.equal(response.body.availableSeats, 130);

    await assertInventory(event._id);
  });

  test('allows event deletion after all bookings are cancelled', async () => {
    const event = await createEvent();

    const booking = await createBooking(event._id, 5);

    const cancellation = await cancelBooking(booking._id);

    assert.equal(cancellation.status, 200);

    const response = await request(app)
      .delete(`/api/events/${event._id}`)
      .set('Authorization', `Bearer ${adminToken}`);

    assert.equal(response.status, 204);

    const stored = await Event.findById(event._id);

    assert.equal(stored.deleted, true);

    await assertInventory(event._id);
  });
});

// ============================================================
// 10. PRICING AND INVENTORY CONSISTENCY
// ============================================================

describe('Pricing and Inventory Consistency', () => {
  test('preserves original booking prices after event price changes', async () => {
    const event = await createEvent({
      price: 49900,
    });

    const booking = await createBooking(event._id, 2);

    const response = await updateEvent(event, {
      price: 79900,
    });

    assert.equal(response.status, 200);

    const stored = await Booking.findById(booking._id);

    assert.equal(stored.ticketPrice, 49900);
    assert.equal(stored.totalPrice, 99800);

    const newBooking = await createBooking(event._id, 2);

    assert.equal(newBooking.ticketPrice, 79900);
    assert.equal(newBooking.totalPrice, 159800);

    await assertInventory(event._id);
  });

  test('ignores client-supplied prices and booking ownership', async () => {
    const event = await createEvent({
      price: 49900,
    });

    const response = await request(app)
      .post(`/api/events/${event._id}/book`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        tickets: 3,
        ticketPrice: 1,
        totalPrice: 1,
        user: secondCustomer._id.toString(),
        status: 'cancelled',
      });

    assert.equal(response.status, 201);

    assert.equal(response.body.ticketPrice, 49900);
    assert.equal(response.body.totalPrice, 149700);
    assert.equal(response.body.status, 'confirmed');

    assert.equal(response.body.user, customer._id.toString());

    await assertInventory(event._id);
  });

  test('supports bookings for free events', async () => {
    const event = await createEvent({
      price: 0,
    });

    const booking = await createBooking(event._id, 3);

    assert.equal(booking.ticketPrice, 0);
    assert.equal(booking.totalPrice, 0);

    await assertInventory(event._id);
  });

  test('maintains inventory consistency across multiple booking operations', async () => {
    const event = await createEvent({
      totalSeats: 100,
    });

    const first = await createBooking(event._id, 10);

    await createBooking(event._id, 15, secondCustomerToken);

    await createBooking(event._id, 20);

    await assertInventory(event._id);

    const cancellation = await cancelBooking(first._id);

    assert.equal(cancellation.status, 200);

    await assertInventory(event._id);

    const addition = await request(app)
      .post(`/api/events/${event._id}/add-seats`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        seats: 50,
      });

    assert.equal(addition.status, 200);

    await assertInventory(event._id);

    const stored = await Event.findById(event._id);

    assert.equal(stored.totalSeats, 150);
    assert.equal(stored.availableSeats, 115);

    assert.equal(
      await Booking.countDocuments({
        status: 'confirmed',
      }),
      2
    );

    assert.equal(
      await Booking.countDocuments({
        status: 'cancelled',
      }),
      1
    );
  });
});
