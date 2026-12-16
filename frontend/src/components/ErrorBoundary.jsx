import { Component } from 'react';

/** Shows a way out instead of a blank page if rendering ever fails. React needs a class for this. */
export class ErrorBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="splash" role="alert">
        <div className="card empty">
          <h1>Something went wrong</h1>
          <p>Your saved readings are safe. Reload the page to carry on.</p>
          <button type="button" className="button" onClick={() => window.location.assign('/')}>
            Reload Sweety
          </button>
        </div>
      </main>
    );
  }
}
