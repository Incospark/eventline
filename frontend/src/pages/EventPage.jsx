import React, { useCallback, useState, useRef } from 'react';
import { Link, useParams } from 'react-router-dom';
import PageLoading from '../components/PageLoading';
import RetryMessage from '../components/RetryMessage';
import { useApp } from '../context/AppContext';
import { usePendingAction } from '../hooks/usePendingAction';
import { useResource } from '../hooks/useResource';
import { api } from '../services/api';
import { money } from '../utils/event-format';

export default function EventPage() {
  const { id } = useParams();

  const { call, session, setNotice } = useApp();

  const [quantity, setQuantity] = useState(1);
  const { pending: booking, run } = usePendingAction();
  const lastAttempt = useRef(null);
  const load = useCallback(async (signal) => {
    return (await api.get(`/events/${id}`, { signal })).data;
  }, [id]);
  const { data: event, loading, error, refresh } = useResource(load);
  const user = session?.user.id;
  const previous = lastAttempt.current;
  const canRetry = previous?.user === user && previous?.event === id && previous?.quantity === quantity;

  // Handle Ticket Booking

  const handleBooking = async (submitEvent) => {
    submitEvent.preventDefault();
    if (!user) return;

    await run(() => call(async () => {
      const key = canRetry ? previous.key : crypto.randomUUID();
      lastAttempt.current = { user, event: id, quantity, key };
      const { data } = await api.post(`/events/${id}/book`, { tickets: quantity }, {
        headers: { 'Idempotency-Key': key },
      });
      lastAttempt.current = null;
      refresh();
      setNotice(data.status === 'cancelled' ? 'This booking was already cancelled.' : 'Booking confirmed');
    }));
  };

  // Loading State

  if (loading) {
    return <PageLoading>Loading event…</PageLoading>;
  }
  if (error) return <RetryMessage error={error} retry={refresh} />;

  const available = Number.isInteger(quantity) && quantity > 0 && quantity <= event.availableSeats &&
    new Date(event.date) > new Date();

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
              max={canRetry ? Math.max(event.availableSeats, quantity) : event.availableSeats}
              value={quantity}
              disabled={booking}
              required
              onChange={(inputEvent) => setQuantity(Number(inputEvent.target.value))}
            />
          </label>

          {/* Total Booking Price */}

          <p>Total: {money(quantity * event.price)}</p>

          <button disabled={booking || (!available && !canRetry)}>
            {booking ? 'Confirming…' : 'Confirm booking'}
          </button>
        </form>
      ) : (
        <Link to="/login" state={{ returnTo: `/events/${id}` }}>Login to book</Link>
      )}
    </section>
  );
}
