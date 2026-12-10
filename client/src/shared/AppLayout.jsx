import { Link, NavLink } from 'react-router-dom';

export default function AppLayout({ children, projectId, workspaceName }) {
  return (
    <div className="app-shell">
      <header className="topbar">
        <Link className="brand" to="/" aria-label="DevFlow home">◈ DevFlow</Link>
        <nav className="topbar-nav" aria-label="Project navigation">
          <NavLink to={`/projects/${projectId}`} end>Overview</NavLink>
          <NavLink to={`/projects/${projectId}/board`}>Board</NavLink>
        </nav>
        <div className="workspace-label">
          <span className="workspace-dot" aria-hidden="true" />
          <span>{workspaceName || 'Project workspace'}</span>
        </div>
      </header>
      <main className="app-content">{children}</main>
      <footer className="app-footer">DevFlow · Collaborative Project Management</footer>
    </div>
  );
}
