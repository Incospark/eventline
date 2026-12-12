import React, { useState, useEffect, useRef, createContext, useContext } from 'react';

import { createRoot } from 'react-dom/client';

import { BrowserRouter, Routes, Route, Link, useNavigate, useParams } from 'react-router-dom';

import axios from 'axios';
import './style.css';

// ============================================================
// 1. API CONFIGURATION
// ============================================================

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api',
});

// ============================================================
// 2. GLOBAL CONTEXT AND UTILITY FUNCTIONS
// ============================================================

const C = createContext();

const money = (amount) => `₹${(amount / 100).toFixed(2)}`;

const categories = ['Concert', 'Conference', 'Sports', 'Theatre', 'Other'];

const error = (err) => err.response?.data?.message || err.message;

// ============================================================
// 3. MAIN APPLICATION
// ============================================================

function App() {
  const [session, setSession] = useState(null);
  const [notice, setNotice] = useState('');

  const call = async (fn) => {
    try {
      setNotice('');
      return await fn();
    } catch (err) {
      setNotice(error(err));
      return null;
    }
  };

  api.defaults.headers.common.Authorization = session ? `Bearer ${session.token}` : '';

  return (
    <C.Provider
      value={{
        session,
        setSession,
        call,
        setNotice,
      }}
    >
      {/* Navigation Bar */}

      <nav className="bg-white border-b p-4 flex flex-wrap gap-5 items-center">
        <Link to="/" className="text-2xl">
          Eventline
        </Link>

        <Link to="/">Explore</Link>

        {session ? (
          <>
            <Link to="/bookings">My bookings</Link>

            {session.user.role === 'admin' && <Link to="/admin">Admin</Link>}

            <button onClick={() => setSession(null)}>Sign out</button>
          </>
        ) : (
          <>
            <Link to="/login">Login</Link>

            <Link to="/register">Register</Link>
          </>
        )}
      </nav>

      {/* Main Application Content */}

      <main className="max-w-6xl mx-auto p-5">
        {notice && (
          <p role="status" className="bg-white border p-3 mb-4 rounded">
            {notice}
          </p>
        )}

        {/* Application Routes */}

        <Routes>
          <Route path="/" element={<Events />} />

          <Route path="/login" element={<Auth key="login" />} />

          <Route path="/register" element={<Auth key="register" register />} />

          <Route path="/events/:id" element={<Detail />} />

          <Route path="/bookings" element={<Bookings />} />

          <Route path="/admin" element={<Admin />} />

          <Route path="*" element={<p>Page not found.</p>} />
        </Routes>
      </main>
    </C.Provider>
  );
}

// ============================================================
// 4. AUTHENTICATION — LOGIN AND REGISTRATION
// ============================================================

function Auth({ register = false }) {
  const { call, setSession } = useContext(C);

  const navigate = useNavigate();

  const handleSubmit = (event) => {
    event.preventDefault();

    const body = Object.fromEntries(new FormData(event.target));

    call(async () => {
      const response = await api.post(`/auth/${register ? 'register' : 'login'}`, body);

      setSession(response.data);

      navigate('/');
    });
  };

  return (
    <form className="bg-white p-6 rounded-xl max-w-md mx-auto grid gap-4" onSubmit={handleSubmit}>
      <h1 className="text-2xl font-bold">{register ? 'Create account' : 'Welcome back'}</h1>

      {/* Registration Name Field */}

      {register && (
        <label>
          Name
          <input name="name" required />
        </label>
      )}

      {/* Email Field */}

      <label>
        Email
        <input name="email" type="email" required />
      </label>

      {/* Password Field */}

      <label>
        Password
        <input name="password" type="password" minLength={8} required />
      </label>

      <button>Continue</button>
    </form>
  );
}

// ============================================================
// 5. EXPLORE EVENTS PAGE
// ============================================================

function Events() {
  const { call } = useContext(C);

  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [filters, setFilters] = useState({});
  const [loading, setLoading] = useState(true);

  // Fetch Events From Backend

  useEffect(() => {
    setLoading(true);

    call(async () => {
      const { data } = await api.get('/events', {
        params: {
          ...filters,
          page,
        },
      });

      setItems(data.items);
      setTotal(data.total);
    }).finally(() => {
      setLoading(false);
    });
  }, [filters, page]);

  // Handle Search and Filters

  const handleSearch = (event) => {
    event.preventDefault();

    const formFilters = Object.fromEntries(
      [...new FormData(event.target)].filter(([, value]) => value)
    );

    // Convert Rupees Into Paise

    for (const key of ['minPrice', 'maxPrice']) {
      if (formFilters[key]) {
        formFilters[key] = Math.round(Number(formFilters[key]) * 100);
      }
    }

    setPage(1);
    setFilters(formFilters);
  };

  return (
    <>
      {/* Page Heading */}

      <h1 className="text-4xl font-bold my-6">Find your next experience</h1>

      {/* Search and Filter Form */}

      <form className="flex flex-wrap gap-2 mb-6" onSubmit={handleSearch}>
        <input name="name" placeholder="Search events" />

        <input name="venue" placeholder="Venue" />

        {/* Category Filter */}

        <select name="category">
          <option value="">All categories</option>

          {categories.map((category) => (
            <option key={category}>{category}</option>
          ))}
        </select>

        {/* Date Filters */}

        <label>
          From
          <input name="from" type="date" />
        </label>

        <label>
          To
          <input name="to" type="date" />
        </label>

        {/* Price Filters */}

        <input name="minPrice" type="number" min="0" placeholder="Min ₹" />

        <input name="maxPrice" type="number" min="0" placeholder="Max ₹" />

        <button>Search</button>
      </form>

      {/* Events Listing */}

      {loading ? (
        <p>Loading…</p>
      ) : items.length === 0 ? (
        <p>No events found.</p>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {items.map((event) => (
            <article key={event._id} className="bg-white rounded-xl overflow-hidden shadow-sm">
              {/* Event Category */}

              <div className="bg-indigo-950 text-white p-6 text-xl">{event.category}</div>

              {/* Event Information */}

              <div className="p-5 grid gap-2">
                <h2 className="text-xl font-bold">{event.name}</h2>

                <p>
                  {event.venue} · {new Date(event.date).toLocaleString()}
                </p>

                <p>
                  {money(event.price)} · {event.availableSeats} seats
                </p>

                {/* Booking Availability */}

                {event.availableSeats > 0 ? (
                  <Link to={`/events/${event._id}`}>Book / details</Link>
                ) : (
                  <button disabled>Sold out</button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Pagination */}

      <div className="flex gap-3 mt-5">
        <button disabled={page === 1} onClick={() => setPage(page - 1)}>
          Previous
        </button>

        <span>Page {page}</span>

        <button disabled={page * 20 >= total} onClick={() => setPage(page + 1)}>
          Next
        </button>
      </div>
    </>
  );
}

// ============================================================
// 6. EVENT DETAILS AND TICKET BOOKING
// ============================================================

function Detail() {
  const { id } = useParams();

  const { call, session, setNotice } = useContext(C);

  const [event, setEvent] = useState(null);
  const [quantity, setQuantity] = useState(1);
  const [booking, setBooking] = useState(false);
  const bookingInFlight = useRef(false);
  const lastAttempt = useRef(null);

  // Fetch Individual Event Details

  const load = () =>
    call(async () => {
      const response = await api.get(`/events/${id}`);

      setEvent(response.data);
    });

  useEffect(() => {
    load();
  }, [id]);

  // Handle Ticket Booking

  const handleBooking = async (submitEvent) => {
    submitEvent.preventDefault();
    if (!session || bookingInFlight.current) return;

    const user = session.user.id;
    const previous = lastAttempt.current;
    const sameRequest = previous?.user === user && previous.event === id && previous.quantity === quantity;
    bookingInFlight.current = true;
    setBooking(true);

    try {
      await call(async () => {
        const key = sameRequest ? previous.key : crypto.randomUUID();
        lastAttempt.current = { user, event: id, quantity, key };
        await api.post(`/events/${id}/book`, { tickets: quantity }, {
          headers: { 'Idempotency-Key': key },
        });
        lastAttempt.current = null;

        await load();
        setNotice('Booking confirmed');
      });
    } finally {
      bookingInFlight.current = false;
      setBooking(false);
    }
  };

  // Loading State

  if (!event) {
    return <p>Loading event…</p>;
  }

  return (
    <section className="bg-white p-6 rounded-xl grid gap-4">
      {/* Event Name */}

      <h1 className="text-3xl font-bold">{event.name}</h1>

      {/* Event Location and Date */}

      <p>
        {event.venue} · {new Date(event.date).toLocaleString()}
      </p>

      {/* Ticket Price and Availability */}

      <p>
        {money(event.price)} per ticket · {event.availableSeats} available
      </p>

      {/* Booking Form */}

      {session ? (
        <form className="grid gap-3" onSubmit={handleBooking}>
          <label>
            Tickets
            <input
              type="number"
              min="1"
              max={event.availableSeats}
              value={quantity}
              disabled={booking}
              onChange={(inputEvent) => setQuantity(Number(inputEvent.target.value))}
            />
          </label>

          {/* Total Booking Price */}

          <p>Total: {money(quantity * event.price)}</p>

          <button disabled={booking || !event.availableSeats || new Date(event.date) <= new Date()}>
            {booking ? 'Confirming…' : 'Confirm booking'}
          </button>
        </form>
      ) : (
        <Link to="/login">Login to book</Link>
      )}
    </section>
  );
}

// ============================================================
// 7. MY BOOKINGS PAGE
// ============================================================

function Bookings() {
  const { session, call } = useContext(C);

  const [items, setItems] = useState([]);

  // Fetch Customer Bookings

  const load = () =>
    call(async () => {
      const response = await api.get('/bookings/me');

      setItems(response.data);
    });

  useEffect(() => {
    if (session) {
      load();
    }
  }, [session]);

  // Cancel Booking

  const handleCancel = (bookingId) => {
    call(async () => {
      await api.post(`/bookings/${bookingId}/cancel`);

      await load();
    });
  };

  // Authentication Check

  if (!session) {
    return <Link to="/login">Login first</Link>;
  }

  return (
    <>
      <h1 className="text-3xl font-bold mb-4">My bookings</h1>

      {/* Empty Booking State */}

      {!items.length && <p>No bookings yet.</p>}

      {/* Booking History */}

      {items.map((booking) => (
        <article key={booking._id} className="bg-white p-5 rounded-xl mb-3">
          <h2 className="font-bold">{booking.event?.name}</h2>

          <p>
            {booking.event?.venue} · {new Date(booking.event?.date).toLocaleString()}
          </p>

          <p>
            {booking.tickets} tickets · {money(booking.totalPrice)} · {booking.status}
          </p>

          <p>Booked {new Date(booking.createdAt).toLocaleString()}</p>

          {/* Cancellation Availability */}

          {booking.status === 'confirmed' && new Date(booking.event?.date) > new Date() && (
            <button onClick={() => handleCancel(booking._id)}>Cancel</button>
          )}
        </article>
      ))}
    </>
  );
}

// ============================================================
// 8. ADMIN DASHBOARD
// ============================================================

function Admin() {
  const { session, call } = useContext(C);

  const [items, setItems] = useState([]);
  const [edit, setEdit] = useState(null);

  // Fetch All Events

  const load = () =>
    call(async () => {
      const response = await api.get('/events', {
        params: {
          limit: 100,
        },
      });

      setItems(response.data.items);
    });

  useEffect(() => {
    if (session?.user.role === 'admin') {
      load();
    }
  }, [session]);

  // Admin Authorization Check

  if (session?.user.role !== 'admin') {
    return <p>Admin access required.</p>;
  }

  // Convert UTC Date Into Local Date Format

  const local = (date) => {
    const value = new Date(date);

    return new Date(+value - value.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  };

  // Create or Update Event

  const handleSubmit = (event) => {
    event.preventDefault();

    const body = Object.fromEntries(new FormData(event.target));

    body.price = Math.round(Number(body.price) * 100);

    body.totalSeats = Number(body.totalSeats);

    body.date = new Date(body.date).toISOString();

    call(async () => {
      if (edit) {
        await api.put(`/events/${edit._id}`, body);
      } else {
        await api.post('/events', body);
      }

      setEdit(null);

      await load();
    });
  };

  // Delete Event

  const handleDelete = (eventId) => {
    if (confirm('Delete event?')) {
      call(async () => {
        await api.delete(`/events/${eventId}`);

        await load();
      });
    }
  };

  // Add Additional Seats

  const handleAddSeats = (submitEvent, eventId) => {
    submitEvent.preventDefault();

    const seats = Number(new FormData(submitEvent.target).get('seats'));

    call(async () => {
      await api.post(`/events/${eventId}/add-seats`, {
        seats,
      });

      await load();
    });
  };

  return (
    <>
      {/* Admin Dashboard Heading */}

      <h1 className="text-3xl font-bold mb-4">Admin dashboard</h1>

      {/* Event Creation and Editing Form */}

      <form
        key={edit?._id || 'new'}
        className="bg-white p-5 rounded-xl grid sm:grid-cols-2 gap-3"
        onSubmit={handleSubmit}
      >
        {/* Basic Event Information */}

        {['code', 'name', 'venue'].map((field) => (
          <label key={field}>
            {field}

            <input name={field} defaultValue={edit?.[field]} required />
          </label>
        ))}

        {/* Event Category */}

        <label>
          Category
          <select name="category" defaultValue={edit?.category}>
            {categories.map((category) => (
              <option key={category}>{category}</option>
            ))}
          </select>
        </label>

        {/* Event Date */}

        <label>
          Date
          <input
            type="datetime-local"
            name="date"
            defaultValue={edit ? local(edit.date) : ''}
            required
          />
        </label>

        {/* Ticket Price */}

        <label>
          Price ₹
          <input
            type="number"
            step="0.01"
            min="0"
            name="price"
            defaultValue={edit ? edit.price / 100 : ''}
            required
          />
        </label>

        {/* Total Available Seats */}

        <label>
          Total seats
          <input type="number" min="1" name="totalSeats" defaultValue={edit?.totalSeats} required />
        </label>

        {/* Submit Button */}

        <button>{edit ? 'Save changes' : 'Create event'}</button>

        {/* Cancel Editing */}

        {edit && (
          <button type="button" onClick={() => setEdit(null)}>
            Cancel edit
          </button>
        )}
      </form>

      {/* Existing Events */}

      {items.map((event) => (
        <article
          key={event._id}
          className="bg-white p-4 rounded-xl mt-3 flex flex-wrap gap-3 items-center"
        >
          <strong>{event.name}</strong>

          <span>
            {event.availableSeats}/{event.totalSeats} seats
          </span>

          {/* Edit Event */}

          <button onClick={() => setEdit(event)}>Edit</button>

          {/* Delete Event */}

          <button onClick={() => handleDelete(event._id)}>Delete</button>

          {/* Add Seats Form */}

          <form
            className="flex gap-2"
            onSubmit={(submitEvent) => handleAddSeats(submitEvent, event._id)}
          >
            <input className="w-24" name="seats" type="number" min="1" required />

            <button>Add seats</button>
          </form>
        </article>
      ))}
    </>
  );
}

// ============================================================
// 9. APPLICATION ENTRY POINT
// ============================================================

createRoot(document.getElementById('root')).render(
  <BrowserRouter>
    <App />
  </BrowserRouter>
);
