import { Link } from 'react-router-dom';
import './auth.css';

/**
 * Responsive two-column shell shared by the auth pages:
 * a product panel on wide screens and a single centred card on mobile.
 */
export default function AuthLayout({ title, subtitle, children, footer }) {
  return (
    <div className="auth-shell">
      <a className="skip-link" href="#auth-main">
        Skip to form
      </a>
      <header className="auth-header">
        <Link className="brand" to="/">
          <span aria-hidden="true">◈ </span>DevFlow
        </Link>
      </header>
      <div className="auth-grid">
        <aside className="auth-aside" aria-label="About DevFlow">
          <p className="eyebrow">COLLABORATE · PLAN · DELIVER</p>
          <p className="auth-aside__headline">
            Make teamwork <span>flow naturally.</span>
          </p>
          <ul className="auth-aside__list">
            <li>Organize projects and priorities in one place</li>
            <li>Track tasks from backlog to done</li>
            <li>Collaborate with your whole team</li>
          </ul>
        </aside>
        <main id="auth-main" className="auth-card" tabIndex={-1}>
          <h1 className="auth-card__title">{title}</h1>
          {subtitle && <p className="auth-card__subtitle">{subtitle}</p>}
          {children}
          {footer && <p className="auth-card__footer">{footer}</p>}
        </main>
      </div>
    </div>
  );
}
