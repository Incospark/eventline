import React from 'react';

export default function PageLoading({ children, cards = false }) {
  return (
    <div className="loading-state" role="status">
      <p>{children}</p>
      {cards && (
        <div className="event-grid" aria-hidden="true">
          {[1, 2, 3].map((item) => (
            <div className="skeleton-card" key={item}>
              <div /><span /><span />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
