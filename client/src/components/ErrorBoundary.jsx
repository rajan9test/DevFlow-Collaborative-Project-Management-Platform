import React from 'react';

function ErrorFallback({ onRetry, onGoBack }) {
  return (
    <main className="error-fallback">
      <section className="error-fallback__panel" role="alert" aria-labelledby="error-fallback-title">
        <p className="error-fallback__eyebrow">Something went wrong</p>
        <h1 id="error-fallback-title">This page couldn’t load</h1>
        <p className="error-fallback__message">
          Try loading the page again, or go back to where you were.
        </p>
        <div className="error-fallback__actions">
          <button className="error-fallback__primary" type="button" onClick={onRetry}>
            Try again
          </button>
          <button className="error-fallback__secondary" type="button" onClick={onGoBack}>
            Go back
          </button>
        </div>
      </section>
    </main>
  );
}

export default class ErrorBoundary extends React.Component {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  handleRetry = () => {
    this.setState({ hasError: false });
  };

  handleGoBack = () => {
    window.history.back();
  };

  render() {
    if (this.state.hasError) {
      return <ErrorFallback onRetry={this.handleRetry} onGoBack={this.handleGoBack} />;
    }

    return this.props.children;
  }
}
