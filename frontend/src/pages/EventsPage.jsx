import React, { useCallback, useState } from 'react';
import EventCard from '../components/EventCard';
import PageLoading from '../components/PageLoading';
import Pagination from '../components/Pagination';
import RetryMessage from '../components/RetryMessage';
import { eventFilters } from '../event-filters';
import { useResource } from '../hooks/useResource';
import { api } from '../services/api';
import { categories, eventImage } from '../utils/event-format';

export default function EventsPage() {
  const [page, setPage] = useState(1);
  const [category, setCategory] = useState('');
  const [filters, setFilters] = useState({});
  const load = useCallback(async (signal) => {
    const { data } = await api.get('/events', { params: { ...filters, page }, signal });
    return data;
  }, [filters, page]);
  const { data, loading, error, refresh } = useResource(load);

  function search(event) {
    event.preventDefault();
    setPage(1);
    setFilters(eventFilters(new FormData(event.currentTarget)));
  }

  function chooseCategory(value) {
    setCategory(value);
    setPage(1);
    setFilters(({ category: _previous, ...active }) => value ? { ...active, category: value } : active);
  }

  function clearFilters(event) {
    event.currentTarget.form.reset();
    setCategory('');
    setFilters({});
    setPage(1);
  }

  return (
    <>
      <section className="discovery-hero" aria-labelledby="hero-title">
        <img src={eventImage('Concert')} alt="" width="1650" height="929" fetchPriority="high" />
        <div className="hero-content">
          <h1 id="hero-title">Find your next<br />live event.</h1>
          <p>Discover concerts, sports, theatre and more, then book your seats.</p>
          <a className="button button-accent" href="#discover">Browse events <span aria-hidden="true">↓</span></a>
        </div>
      </section>

      <section id="discover" className="discover-section" tabIndex={-1} aria-labelledby="discover-title">
        <div className="section-heading">
          <h2 id="discover-title">Explore events</h2>
          {data && <p>{data.total} {data.total === 1 ? 'event' : 'events'} found</p>}
        </div>
        <div className="category-chips" role="group" aria-label="Filter by category">
          {['', ...categories].map((option) => (
            <button key={option} className="chip" type="button" aria-pressed={(filters.category ?? '') === option}
              onClick={() => chooseCategory(option)}>
              {option || 'All events'}
            </button>
          ))}
        </div>

        <form className="search-panel" onSubmit={search}>
          <div className="search-row">
            <label>Event name<input name="name" placeholder="Search events" /></label>
            <label>Venue<input name="venue" placeholder="Any venue" /></label>
            <label>Category
              <select name="category" value={category} onChange={(event) => setCategory(event.target.value)}>
                <option value="">All categories</option>
                {categories.map((option) => <option key={option}>{option}</option>)}
              </select>
            </label>
            <button className="button button-dark" type="submit">Search</button>
          </div>
          <details className="advanced-filters">
            <summary>Dates and price</summary>
            <div className="advanced-row">
              <label>From (UTC)<input name="from" type="date" /></label>
              <label>To (UTC)<input name="to" type="date" /></label>
              <label>Min price (₹)<input name="minPrice" type="number" min="0" step="0.01" placeholder="0.00" /></label>
              <label>Max price (₹)<input name="maxPrice" type="number" min="0" step="0.01" placeholder="Any price" /></label>
              <button className="button button-outline" type="button" onClick={clearFilters}>Clear filters</button>
            </div>
          </details>
        </form>

        {loading && <PageLoading cards>Loading events…</PageLoading>}
        {error && <RetryMessage error={error} retry={refresh} />}
        {data?.items.length === 0 && <div className="state-panel"><h3>No events match your search</h3><p>Try another category or adjust your filters.</p></div>}
        {data?.items.length > 0 && <div className="event-grid">{data.items.map((event) => <EventCard key={event._id} event={event} />)}</div>}
        {(page > 1 || data?.total > data?.limit) && (
          <Pagination page={page} limit={data?.limit ?? 20} total={data?.total ?? 0} onPage={setPage} loading={loading} />
        )}
      </section>
    </>
  );
}
