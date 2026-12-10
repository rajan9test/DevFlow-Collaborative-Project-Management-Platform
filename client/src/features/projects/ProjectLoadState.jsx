import { Link } from 'react-router-dom';

export default function ProjectLoadState({ status, onRetry, error, resource = 'project' }) {
  if (status === 'loading') {
    return (
      <section className="project-load-state" role="status" aria-live="polite">
        <span className="loading-indicator" aria-hidden="true" />
        <h1>Loading {resource}…</h1>
        <p>Loading the project workspace.</p>
      </section>
    );
  }

  if (status === 'notFound') {
    return (
      <section className="project-load-state" aria-labelledby="project-not-found-title">
        <p className="eyebrow">PROJECT UNAVAILABLE</p>
        <h1 id="project-not-found-title">Project not found</h1>
        <p>No project is available at this address, or you do not have access. Check the URL or return to the workspace.</p>
        <Link className="primary" to="/">Return to DevFlow</Link>
      </section>
    );
  }

  return (
    <section className="project-load-state" role="alert" aria-labelledby="project-load-error-title">
      <p className="eyebrow">PROJECT UNAVAILABLE</p>
      <h1 id="project-load-error-title">We could not load this {resource}.</h1>
      <p>{error?.message || 'Please try again. If the problem continues, return to the workspace.'}</p>
      <div className="load-state-actions">
        <button className="primary" type="button" onClick={onRetry}>Try again</button>
        <Link className="secondary" to="/">Return to DevFlow</Link>
      </div>
    </section>
  );
}
