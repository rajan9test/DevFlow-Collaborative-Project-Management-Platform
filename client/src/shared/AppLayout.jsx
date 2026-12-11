import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import './app-layout.css';

function ProjectNavigation({ projectId, onNavigate }) {
  return (
    <>
      <NavLink to={`/projects/${projectId}`} end onClick={onNavigate}>Overview</NavLink>
      <NavLink to={`/projects/${projectId}/board`} onClick={onNavigate}>Board</NavLink>
      <NavLink to={`/projects/${projectId}/import`} onClick={onNavigate}>Import</NavLink>
      <NavLink to="/organizations/new" onClick={onNavigate}>Workspaces</NavLink>
      <NavLink to="/settings/preferences" onClick={onNavigate}>Preferences</NavLink>
    </>
  );
}

export default function AppLayout({ children, projectId, workspaceName }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef(null);
  const location = useLocation();

  function closeMenu({ restoreFocus = false } = {}) {
    setMenuOpen(false);
    if (restoreFocus) menuButtonRef.current?.focus();
  }

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!menuOpen) return undefined;
    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [menuOpen]);

  return (
    <div className="app-shell">
      <a className="app-layout-skip-link" href="#project-main-content">Skip to main content</a>
      <header className="topbar">
        <Link className="brand" to="/" aria-label="DevFlow home">◈ DevFlow</Link>
        <div className="workspace-label">
          <span className="workspace-dot" aria-hidden="true" />
          <span>{workspaceName || 'Project workspace'}</span>
        </div>
        <button
          ref={menuButtonRef}
          type="button"
          className="topbar-mobile-toggle"
          aria-label={menuOpen ? 'Close project navigation' : 'Open project navigation'}
          aria-expanded={menuOpen}
          aria-controls="project-mobile-navigation"
          onClick={() => setMenuOpen((open) => !open)}
        >
          <span aria-hidden="true">{menuOpen ? '×' : '☰'}</span>
        </button>
      </header>
      <div className="app-layout-main">
        <aside className="app-sidebar" aria-label="Project sidebar">
          <p className="app-sidebar-heading">Workspace</p>
          <nav className="app-sidebar-nav" aria-label="Project navigation">
            <ProjectNavigation projectId={projectId} />
          </nav>
        </aside>
        <div className="app-main-column">
          <nav
            id="project-mobile-navigation"
            className="topbar-mobile-nav"
            aria-label="Mobile project navigation"
            hidden={!menuOpen}
          >
            <ProjectNavigation projectId={projectId} onNavigate={() => closeMenu()} />
          </nav>
          <main id="project-main-content" className="app-content" tabIndex={-1}>{children}</main>
        </div>
      </div>
      <footer className="app-footer">DevFlow · Collaborative Project Management</footer>
    </div>
  );
}
