import React from 'react';

export default function RetryMessage({ error, retry }) {
  return (
    <div className="state-panel" role="alert">
      <p>{error}</p>
      <button className="button button-outline" type="button" onClick={retry}>Try again</button>
    </div>
  );
}
