import React from 'react';

export default function Pagination({ page, limit, total, onPage, loading }) {
  return (
    <nav className="pagination" aria-label="Pagination">
      <button className="button button-outline" type="button" disabled={page === 1} onClick={() => onPage(page - 1)}>Previous</button>
      <span>Page {page}</span>
      <button className="button button-outline" type="button" disabled={loading || page * limit >= total} onClick={() => onPage(page + 1)}>
        Next
      </button>
    </nav>
  );
}
