import React from 'react';

export default function Pagination({ page, limit, total, onPage, loading }) {
  return (
    <div className="flex gap-3 mt-5" aria-label="Pagination">
      <button type="button" disabled={page === 1} onClick={() => onPage(page - 1)}>Previous</button>
      <span>Page {page}</span>
      <button type="button" disabled={loading || page * limit >= total} onClick={() => onPage(page + 1)}>
        Next
      </button>
    </div>
  );
}
