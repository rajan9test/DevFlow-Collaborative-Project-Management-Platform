import { Link, NavLink, useNavigate } from 'react-router-dom';
import { clearAccessToken, getStoredToken } from '../lib/api.js';

export default function AppLayout({ children, projectId, workspaceName }) {
  const navigate = useNavigate();
  const signedIn = Boolean(getStoredToken());

  function handleSignOut() {
    clearAccessToken();
    navigate('/login', { replace: true });
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <Link className="brand" to={signedIn ? '/dashboard' : '/'} aria-label="DevFlow home">◈ DevFlow</Link>
        <nav className="topbar-nav" aria-label="Project navigation">
          {signedIn && <NavLink to="/dashboard">Dashboard</NavLink>}
          <NavLink to={`/projects/${projectId}`} end>Overview</NavLink>
          <NavLink to={`/projects/${projectId}/board`}>Board</NavLink>
          <NavLink to={`/projects/${projectId}/import`}>Import</NavLink>
          <NavLink to="/organizations/new">Workspaces</NavLink>
        </nav>
        <div className="workspace-label">
          <span className="workspace-dot" aria-hidden="true" />
          <span>{workspaceName || 'Project workspace'}</span>
          {signedIn && (
            <button type="button" className="secondary dashboard-signout" onClick={handleSignOut}>
              Sign out
            </button>
          )}
        </div>
      </header>
      <main className="app-content">{children}</main>
      <footer className="app-footer">DevFlow · Collaborative Project Management</footer>
    </div>
  );
}
