import React from 'react';
import { Link } from 'react-router-dom';
import PageLoading from '../components/PageLoading';
import RetryMessage from '../components/RetryMessage';
import { useApp } from '../context/AppContext';
import { usePendingAction } from '../hooks/usePendingAction';
import { useResource } from '../hooks/useResource';
import { api } from '../services/api';
import { eventDate, eventImage, money } from '../utils/event-format';

const load = async (signal) => (await api.get('/bookings/me', { signal })).data;

export default function BookingsPage() {
  const { call, setNotice } = useApp();
  const { pending, run } = usePendingAction();
  const { data: items, loading, error, refresh } = useResource(load);

  const cancel = (id) => run(() => call(async () => {
    await api.post('/bookings/' + id + '/cancel');
    refresh();
    setNotice('Booking cancelled');
  }));

  return (
    <section className="inner-page">
      <div className="page-heading">
        <h1>My bookings</h1>
        <Link className="button button-outline" to="/">Explore events</Link>
      </div>
      {loading && <PageLoading>Loading bookings…</PageLoading>}
      {error && <RetryMessage error={error} retry={refresh} />}
      {items?.length === 0 && <div className="state-panel"><h2>No bookings yet</h2><p>Your reservations will appear here.</p></div>}
      <div className="booking-list">
        {items?.map((booking) => {
          const event = booking.event;
          const cancellable = booking.status === 'confirmed' && event && new Date(event.date) > new Date();

          return (
            <article key={booking._id} className="ticket-card">
              <img src={eventImage(event?.category, event?.name)} alt="" width="1100" height="619" loading="lazy" />
              <div className="ticket-content">
                <span className={'booking-badge ' + booking.status}>{booking.status}</span>
                <h2>{event?.name ?? 'Event unavailable'}</h2>
                {event && <p><time dateTime={event.date}>{eventDate(event.date)}</time> · {event.venue}</p>}
                <p className="muted">Booked {eventDate(booking.createdAt)}</p>
                <p className="muted">Booking reference <code>{booking._id}</code></p>
              </div>
              <div className="ticket-actions">
                <span>{booking.tickets} {booking.tickets === 1 ? 'ticket' : 'tickets'}</span>
                <strong>{money(booking.totalPrice)}</strong>
                {cancellable && <button className="button button-outline" type="button" aria-label={'Cancel booking for ' + event.name} disabled={pending} onClick={() => {
                  if (window.confirm(`Cancel your booking for ${event.name}?`)) cancel(booking._id);
                }}>Cancel</button>}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
