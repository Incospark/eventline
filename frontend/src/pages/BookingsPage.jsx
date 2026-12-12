import React from 'react';
import PageLoading from '../components/PageLoading';
import RetryMessage from '../components/RetryMessage';
import { useApp } from '../context/AppContext';
import { usePendingAction } from '../hooks/usePendingAction';
import { useResource } from '../hooks/useResource';
import { api } from '../services/api';
import { money } from '../utils/event-format';

const load = async (signal) => (await api.get('/bookings/me', { signal })).data;

export default function BookingsPage() {
  const { call, setNotice } = useApp();
  const { pending, run } = usePendingAction();
  const { data: items, loading, error, refresh } = useResource(load);

  const handleCancel = (bookingId) => run(() => call(async () => {
    await api.post(`/bookings/${bookingId}/cancel`);
    refresh();
    setNotice('Booking cancelled');
  }));

  return (
    <>
      <h1 className="text-3xl font-bold mb-4">My bookings</h1>

      {/* Empty Booking State */}

      {loading && <PageLoading>Loading bookings…</PageLoading>}
      {error && <RetryMessage error={error} retry={refresh} />}
      {items?.length === 0 && <p>No bookings yet.</p>}

      {/* Booking History */}

      {items?.map((booking) => (
        <article key={booking._id} className="bg-white p-5 rounded-xl mb-3">
          <h2 className="font-bold">{booking.event?.name ?? 'Event unavailable'}</h2>

          {booking.event && <p>{booking.event.venue} · {new Date(booking.event.date).toLocaleString()}</p>}

          <p>
            {booking.tickets} tickets · {money(booking.totalPrice)} · {booking.status}
          </p>

          <p>Booked {new Date(booking.createdAt).toLocaleString()}</p>

          {/* Cancellation Availability */}

          {booking.status === 'confirmed' && new Date(booking.event?.date) > new Date() && (
            <button type="button" disabled={pending} onClick={() => handleCancel(booking._id)}>Cancel</button>
          )}
        </article>
      ))}
    </>
  );
}
