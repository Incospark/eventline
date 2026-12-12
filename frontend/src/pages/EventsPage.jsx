import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import PageLoading from '../components/PageLoading';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import { eventFilters } from '../event-filters';
import { categories, money } from '../utils/event-format';

export default function EventsPage() {
  const { call } = useApp();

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

    setPage(1);
    setFilters(eventFilters(new FormData(event.target)));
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
          From (UTC)
          <input name="from" type="date" />
        </label>

        <label>
          To (UTC)
          <input name="to" type="date" />
        </label>

        {/* Price Filters */}

        <input name="minPrice" type="number" min="0" step="0.01" placeholder="Min ₹" />

        <input name="maxPrice" type="number" min="0" step="0.01" placeholder="Max ₹" />

        <button>Search</button>
      </form>

      {/* Events Listing */}

      {loading ? (
        <PageLoading>Loading events…</PageLoading>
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
