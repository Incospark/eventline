import React, { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import PageLoading from '../components/PageLoading';
import Pagination from '../components/Pagination';
import RetryMessage from '../components/RetryMessage';
import { useResource } from '../hooks/useResource';
import { api } from '../services/api';
import { eventFilters } from '../event-filters';
import { categories, money } from '../utils/event-format';

export default function EventsPage() {
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({});
  const load = useCallback(async (signal) => {
    const { data } = await api.get('/events', { params: { ...filters, page }, signal });
    return data;
  }, [filters, page]);
  const { data, loading, error, refresh } = useResource(load);
  const items = data?.items ?? [];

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
      ) : error ? (
        <RetryMessage error={error} retry={refresh} />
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

      <Pagination page={page} limit={data?.limit ?? 20} total={data?.total ?? 0} onPage={setPage} loading={loading} />
    </>
  );
}
