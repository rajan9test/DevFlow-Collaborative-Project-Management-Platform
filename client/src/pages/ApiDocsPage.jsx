import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

export default function ApiDocsPage() {
  const [docs, setDocs] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();

    async function loadDocs() {
      try {
        const response = await fetch('/api/docs', { signal: controller.signal });
        if (!response.ok) throw new Error(`API documentation returned HTTP ${response.status}`);
        const payload = await response.json();
        if (!payload?.success || !Array.isArray(payload?.data?.modules)) {
          throw new Error('The API returned an invalid documentation response');
        }
        setDocs(payload.data);
      } catch (loadError) {
        if (loadError.name !== 'AbortError') setError(loadError.message || 'Unable to load API documentation');
      }
    }

    loadDocs();
    return () => controller.abort();
  }, []);

  return (
    <main className="site-shell api-docs-shell">
      <header className="site-header">
        <div className="header-inner">
          <Link className="brand" to="/" aria-label="DevFlow home">
            <span className="brand-mark" aria-hidden="true">d</span>
            <span>devflow<span className="brand-period">.</span></span>
          </Link>
          <nav className="main-nav" aria-label="API documentation navigation">
            <Link to="/">Home</Link>
            <Link to="/login">Sign in</Link>
          </nav>
          <Link className="header-cta" to="/">Back to DevFlow <span aria-hidden="true">↗</span></Link>
        </div>
      </header>

      <section className="api-docs-hero section-pad">
        <p className="eyebrow">DEVELOPER REFERENCE · REST API</p>
        <h1>Explore the <span>DevFlow API.</span></h1>
        <p>Browse the API modules mounted by the current application. Each module links to its versioned route prefix and any supported legacy alias.</p>
        {docs && <p className="api-docs-meta">{docs.name} · v{docs.version} · Base path <code>{docs.basePath}</code></p>}
      </section>

      {error ? (
        <section className="api-docs-state section-pad" role="alert">
          <h2>Documentation unavailable</h2>
          <p>{error}</p>
          <p>Check that the DevFlow API is running and the development proxy is configured.</p>
        </section>
      ) : !docs ? (
        <section className="api-docs-state section-pad" role="status">Loading API modules…</section>
      ) : (
        <>
          <section className="api-docs-modules section-pad" aria-labelledby="api-modules-heading">
            <div className="section-intro">
              <p className="eyebrow">IMPLEMENTED ROUTE GROUPS</p>
              <h2 id="api-modules-heading">API modules</h2>
              <p>{docs.modules.length} route groups are currently mounted in the server application.</p>
            </div>
            <div className="api-docs-grid">
              {docs.modules.map((module) => (
                <article className="api-docs-card" key={module.name}>
                  <h3>{module.name}</h3>
                  <p>{module.description}</p>
                  <ul>
                    {module.paths.map((path) => <li key={path}><code>{path}</code></li>)}
                  </ul>
                </article>
              ))}
            </div>
          </section>

          <section className="api-docs-conventions section-pad" aria-labelledby="api-conventions-heading">
            <div className="section-intro">
              <p className="eyebrow">REQUEST CONVENTIONS</p>
              <h2 id="api-conventions-heading">Working with the API</h2>
            </div>
            <div className="api-docs-convention-list">
              {Object.entries(docs.conventions || {}).map(([key, value]) => (
                <article key={key}>
                  <h3>{key.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`)}</h3>
                  <p>{typeof value === 'string' ? value : JSON.stringify(value)}</p>
                </article>
              ))}
            </div>
          </section>
        </>
      )}
    </main>
  );
}
