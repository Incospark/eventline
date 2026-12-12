import React from 'react';
import { Link } from 'react-router-dom';
import { eventDate, eventImage, money } from '../utils/event-format';

export default function EventCard({ event }) {
  return (
    <article className="event-card">
      <div className="event-media">
        <img src={eventImage(event.category)} alt="" width="1200" height="675" loading="lazy" />
        <span className="image-label">{event.category}</span>
      </div>
      <div className="event-card-body">
        <time dateTime={event.date}>{eventDate(event.date)}</time>
        <h3>{event.name}</h3>
        <p>{event.venue}</p>
        <div className="event-card-footer">
          <div><span className="muted">{event.availableSeats ? 'Per ticket' : 'Sold out'}</span><strong>{money(event.price)}</strong></div>
          <Link className="button button-outline" to={`/events/${event._id}`} aria-label={`View event: ${event.name}`}>View event<span aria-hidden="true">↗</span></Link>
        </div>
      </div>
    </article>
  );
}
