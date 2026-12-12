import React from 'react';

export default class ErrorBoundary extends React.Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return (
        <main className="max-w-6xl mx-auto p-5">
          <h1>Something went wrong</h1>
          <p>Reload Eventline to try again.</p>
          <button type="button" onClick={() => window.location.reload()}>Reload Eventline</button>
        </main>
      );
    }

    return this.props.children;
  }
}
