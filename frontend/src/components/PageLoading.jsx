import React from 'react';

export default function PageLoading({ children }) {
  return <p className="state-panel" role="status">{children}</p>;
}
