import React, { useState, useEffect, useRef } from 'react';
import { Link, useParams } from 'react-router-dom';
import PageLoading from '../components/PageLoading';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import { money } from '../utils/event-format';

export default function EventPage() {
  const { id } = useParams();

  const { call, session, setNotice } = useApp();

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
    return <PageLoading>Loading event…</PageLoading>;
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
