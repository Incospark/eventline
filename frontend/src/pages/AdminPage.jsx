import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import { categories } from '../utils/event-format';

export default function AdminPage() {
  const { session, call } = useApp();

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
