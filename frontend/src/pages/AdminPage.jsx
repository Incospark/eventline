import React, { useCallback, useState } from 'react';
import PageLoading from '../components/PageLoading';
import Pagination from '../components/Pagination';
import RetryMessage from '../components/RetryMessage';
import { useApp } from '../context/AppContext';
import { usePendingAction } from '../hooks/usePendingAction';
import { useResource } from '../hooks/useResource';
import { api } from '../services/api';
import { categories } from '../utils/event-format';

export default function AdminPage() {
  const { call, setNotice } = useApp();
  const [page, setPage] = useState(1);
  const [edit, setEdit] = useState(null);
  const { pending, run } = usePendingAction();
  const load = useCallback(async (signal) => (await api.get('/events', { params: { page }, signal })).data, [page]);
  const { data, loading, error, refresh } = useResource(load);
  const items = data?.items ?? [];

  // Convert UTC Date Into Local Date Format

  const local = (date) => {
    const value = new Date(date);

    return new Date(+value - value.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  };

  // Create or Update Event

  const handleSubmit = (event) => {
    event.preventDefault();

    const form = event.currentTarget;
    const body = Object.fromEntries(new FormData(form));
    run(() => call(async () => {
      body.price = Math.round(Number(body.price) * 100);
      body.totalSeats = Number(body.totalSeats);
      body.date = edit && body.date === local(edit.date) ? edit.date : new Date(body.date).toISOString();
      if (edit) {
        await api.put(`/events/${edit._id}`, body);
      } else {
        await api.post('/events', body);
        form.reset();
      }

      setEdit(null);
      setNotice(edit ? 'Event updated' : 'Event created');
      refresh();
    }));
  };

  // Delete Event

  const handleDelete = (eventId) => {
    if (!pending && confirm('Delete event?')) {
      run(() => call(async () => {
        await api.delete(`/events/${eventId}`);
        if (edit?._id === eventId) setEdit(null);
        if (items.length === 1 && page > 1) setPage(page - 1);
        else refresh();
        setNotice('Event deleted');
      }));
    }
  };

  // Add Additional Seats

  const handleAddSeats = (submitEvent, eventId) => {
    submitEvent.preventDefault();

    const seats = Number(new FormData(submitEvent.target).get('seats'));

    run(() => call(async () => {
      await api.post(`/events/${eventId}/add-seats`, {
        seats,
      });

      refresh();
      setNotice('Seats added');
    }));
  };

  return (
    <section className="inner-page admin-page">
      <div className="page-heading">
        <h1>Admin dashboard</h1>
        {data && <p>{data.total} upcoming {data.total === 1 ? 'event' : 'events'}</p>}
      </div>

      <div className="admin-layout">
        <form key={edit?._id || 'new'} className="admin-editor" onSubmit={handleSubmit}>
          <h2>{edit ? 'Edit event' : 'Create an event'}</h2>
          {['code', 'name', 'venue'].map((field) => (
            <label key={field} className="admin-label">
              {field}
              <input name={field} defaultValue={edit?.[field]} required />
            </label>
          ))}
          <label>Category
            <select name="category" defaultValue={edit?.category}>
              {categories.map((category) => <option key={category}>{category}</option>)}
            </select>
          </label>
          <label>Date
            <input type="datetime-local" name="date" defaultValue={edit ? local(edit.date) : ''} required />
          </label>
          <div className="admin-number-row">
            <label>Price (₹)
              <input type="number" step="0.01" min="0" name="price" defaultValue={edit ? edit.price / 100 : ''} required />
            </label>
            <label>Total seats
              <input type="number" min="1" name="totalSeats" defaultValue={edit?.totalSeats} required />
            </label>
          </div>
          <button className="button button-dark" disabled={pending}>{edit ? 'Save changes' : 'Create event'}</button>
          {edit && <button className="button button-outline" type="button" disabled={pending} onClick={() => setEdit(null)}>Cancel edit</button>}
        </form>

        <section className="admin-list" aria-labelledby="admin-list-title">
          <h2 id="admin-list-title">Upcoming events</h2>
          {loading && <PageLoading>Loading upcoming events…</PageLoading>}
          {error && <RetryMessage error={error} retry={refresh} />}
          {data && !items.length && <p className="state-panel">No upcoming events.</p>}
          {items.map((event) => (
            <article key={event._id} className="admin-event">
              <div>
                <h3>{event.name}</h3>
                <p>{event.venue} · {event.availableSeats}/{event.totalSeats} seats</p>
              </div>
              <div className="admin-actions">
                <button className="button button-outline" type="button" aria-label={'Edit ' + event.name} disabled={pending} onClick={() => setEdit(event)}>Edit</button>
                <button className="button button-outline button-danger" type="button" aria-label={'Delete ' + event.name} disabled={pending} onClick={() => handleDelete(event._id)}>Delete</button>
                <form onSubmit={(submitEvent) => handleAddSeats(submitEvent, event._id)}>
                  <input name="seats" aria-label={'Seats to add for ' + event.name} type="number" min="1" required />
                  <button className="button button-dark" aria-label={'Add seats for ' + event.name} disabled={pending}>Add seats</button>
                </form>
              </div>
            </article>
          ))}
          {(page > 1 || data?.total > data?.limit) && (
            <Pagination page={page} limit={data?.limit ?? 20} total={data?.total ?? 0} onPage={setPage} loading={loading} />
          )}
        </section>
      </div>
    </section>
  );
}
