import React from 'react';

export default function RetryMessage({ error, retry }) {
  return (
    <div className="grid gap-3" role="alert">
      <p>{error}</p>
      <button type="button" onClick={retry}>Try again</button>
    </div>
  );
}
