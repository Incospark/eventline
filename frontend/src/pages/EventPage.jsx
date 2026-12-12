import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import PageLoading from '../components/PageLoading';
import RetryMessage from '../components/RetryMessage';
import { useApp } from '../context/AppContext';
import { usePendingAction } from '../hooks/usePendingAction';
import { useResource } from '../hooks/useResource';
import { api } from '../services/api';
import { eventDate, eventImage, money } from '../utils/event-format';

export default function EventPage() {
  const { id } = useParams();
  const { call, session, setNotice } = useApp();
  const [quantity, setQuantity] = useState(1);
  const { pending: booking, run } = usePendingAction();
  const lastAttempt = useRef(null);
  const load = useCallback(async (signal) => (await api.get('/events/' + id, { signal })).data, [id]);
  const { data: event, loading, error, refresh } = useResource(load);
  const user = session?.user.id;
  const previous = lastAttempt.current;
  const canRetry = previous?.user === user && previous?.event === id && previous?.quantity === quantity;

  useEffect(() => {
    if (event) document.title = event.name + ' | Eventline';
  }, [event]);

  async function book(submitEvent) {
    submitEvent.preventDefault();
    if (!user) return;
    await run(() => call(async () => {
      const key = canRetry ? previous.key : crypto.randomUUID();
      lastAttempt.current = { user, event: id, quantity, key };
      const { data } = await api.post('/events/' + id + '/book', { tickets: quantity }, {
        headers: { 'Idempotency-Key': key },
      });
      lastAttempt.current = null;
      refresh();
      setNotice(data.status === 'cancelled' ? 'This booking was already cancelled.' : 'Booking confirmed');
    }));
  }

  if (loading) return <PageLoading>Loading event…</PageLoading>;
  if (error) return <RetryMessage error={error} retry={refresh} />;

  const started = new Date(event.date) <= new Date();
  const validQuantity = Number.isInteger(quantity) && quantity > 0;
  const available = validQuantity && quantity <= event.availableSeats && !started;
  const description = started ? 'This event has started' : event.availableSeats ? event.availableSeats + ' seats available' : 'Sold out';

  return (
    <div className="detail-page">
      <Link className="back-link" to="/">← Explore events</Link>
      <div className="detail-media">
        <img src={eventImage(event.category, event.name)} alt="" width="1200" height="675" fetchPriority="high" />
        <span className="image-label">{event.category}</span>
      </div>
      <div className="detail-layout">
        <section className="detail-info">
          <h1>{event.name}</h1>
          <dl className="event-facts">
            <div><dt>When</dt><dd><time dateTime={event.date}>{eventDate(event.date)}</time></dd></div>
            <div><dt>Where</dt><dd>{event.venue}</dd></div>
            <div><dt>Availability</dt><dd>{description}</dd></div>
          </dl>
        </section>
        <aside className="booking-panel" aria-labelledby="booking-heading">
          <h2 id="booking-heading">Your tickets</h2>
          <p><strong>{event.price === 0 ? 'FREE' : money(event.price)}</strong> per ticket</p>
          {session ? (
            <form onSubmit={book} aria-busy={booking}>
              <label>Tickets
                <input type="number" min="1" max={canRetry ? Math.max(event.availableSeats, quantity) : event.availableSeats}
                  value={quantity} disabled={booking || ((started || !event.availableSeats) && !canRetry)} required
                  onChange={(inputEvent) => setQuantity(Number(inputEvent.target.value))} />
              </label>
              <div className="booking-total"><span>Total</span><strong>{validQuantity ? money(quantity * event.price) : '—'}</strong></div>
              <button className="button button-dark" disabled={booking || (!available && !canRetry)}>
                {booking ? 'Confirming…' : 'Confirm booking'}
              </button>
            </form>
          ) : !started && event.availableSeats > 0 ? (
            <Link className="button button-dark" to="/login" state={{ returnTo: '/events/' + id }}>Login to book</Link>
          ) : <p className="muted">{description}</p>}
        </aside>
      </div>
    </div>
  );
}
