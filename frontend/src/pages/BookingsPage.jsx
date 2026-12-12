import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import { money } from '../utils/event-format';

export default function BookingsPage() {
  const { session, call } = useApp();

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
