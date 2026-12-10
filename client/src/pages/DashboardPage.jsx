import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { clearAccessToken, getStoredToken } from '../lib/api.js';
import {
  changePassword,
  getCurrentUser,
  getOnboarding,
  getOrganizationProjects,
  getOrganizations,
  updateOnboardingDismissal,
} from '../features/onboarding/api.js';
import '../features/onboarding/onboarding.css';

export default function DashboardPage() {
  const navigate = useNavigate();
  const [user, setUser] = useState(null);
  const [onboarding, setOnboarding] = useState(null);
  const [organizations, setOrganizations] = useState([]);
  const [projectsByOrg, setProjectsByOrg] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [savingOnboarding, setSavingOnboarding] = useState(false);

  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [passwordStatus, setPasswordStatus] = useState({ error: '', message: '', saving: false });

  const loadDashboard = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      navigate('/login?next=/dashboard', { replace: true });
      return;
    }

    setLoading(true);
    setError('');
    try {
      const [currentUser, orgs, onboardingState] = await Promise.all([
        getCurrentUser(),
        getOrganizations(),
        getOnboarding().catch(() => null),
      ]);
      setUser(currentUser);
      setOrganizations(orgs);
      setOnboarding(onboardingState);

      const projectEntries = await Promise.all(
        orgs.map(async (org) => {
          try {
            return [org.id, await getOrganizationProjects(org.id)];
          } catch {
            return [org.id, []];
          }
        })
      );
      setProjectsByOrg(Object.fromEntries(projectEntries));
    } catch (err) {
      if (err?.status === 401) {
        clearAccessToken();
        navigate('/login?next=/dashboard', { replace: true });
        return;
      }
      setError(err?.message || 'Could not load your dashboard.');
    } finally {
      setLoading(false);
    }
  }, [navigate]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  function handleSignOut() {
    clearAccessToken();
    navigate('/login', { replace: true });
  }

  async function handleOnboardingDismiss(dismissed) {
    setSavingOnboarding(true);
    try {
      await updateOnboardingDismissal(dismissed);
      setOnboarding(await getOnboarding());
    } catch (err) {
      setError(err?.message || 'Could not update onboarding checklist.');
    } finally {
      setSavingOnboarding(false);
    }
  }

  async function handlePasswordSubmit(event) {
    event.preventDefault();
    setPasswordStatus({ error: '', message: '', saving: true });
    try {
      await changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setPasswordStatus({ error: '', message: 'Password updated successfully.', saving: false });
    } catch (err) {
      const details = Array.isArray(err?.errors)
        ? err.errors.map((item) => item?.message).filter(Boolean).join(' ')
        : '';
      setPasswordStatus({
        error: details || err?.message || 'Could not update password.',
        message: '',
        saving: false,
      });
    }
  }

  const totalProjects = Object.values(projectsByOrg).reduce((sum, list) => sum + list.length, 0);

  return (
    <div className="app-shell">
      <header className="topbar">
        <Link className="brand" to="/dashboard" aria-label="DevFlow dashboard">◈ DevFlow</Link>
        <nav className="topbar-nav" aria-label="Dashboard navigation">
          <Link to="/dashboard">Dashboard</Link>
          <Link to="/organizations/new">Organizations</Link>
          <Link to="/projects/new">New project</Link>
          <Link to="/import">Import CSV</Link>
          <Link to="/onboarding">Checklist</Link>
        </nav>
        <div className="workspace-label">
          <span className="workspace-dot" aria-hidden="true" />
          <span>{user?.name || 'Signed in'}</span>
          <button type="button" className="secondary dashboard-signout" onClick={handleSignOut}>
            Sign out
          </button>
        </div>
      </header>

      <main className="app-content dashboard-content">
        <section className="project-heading" aria-labelledby="dashboard-title">
          <div>
            <p className="eyebrow">WORKSPACE DASHBOARD</p>
            <h1 id="dashboard-title">
              {user?.name ? `Welcome back, ${user.name}` : 'Your workspace'}
            </h1>
            <p className="project-description">
              Jump back into your organizations, projects, task boards, and CSV imports.
            </p>
          </div>
          <div className="project-heading-actions">
            <Link className="primary" to="/projects/new">+ New project</Link>
            <Link className="secondary" to="/organizations/new">+ New organization</Link>
            <Link className="secondary" to="/team/invite">Invite teammates</Link>
          </div>
        </section>

        {loading && <p role="status">Loading your workspace…</p>}

        {!loading && error && (
          <div className="onboarding-message" role="alert">
            <p>{error}</p>
            <button type="button" className="primary button" onClick={loadDashboard}>Try again</button>
          </div>
        )}

        {!loading && !error && (
          <>
            <section className="dashboard-summary" aria-label="Workspace summary">
              <article className="stat-card">
                <span className="stat-icon stat-icon-violet" aria-hidden="true">◈</span>
                <div>
                  <p>Organizations</p>
                  <strong>{organizations.length}</strong>
                  <span>active memberships</span>
                </div>
              </article>
              <article className="stat-card">
                <span className="stat-icon stat-icon-green" aria-hidden="true">◫</span>
                <div>
                  <p>Projects</p>
                  <strong>{totalProjects}</strong>
                  <span>across your workspaces</span>
                </div>
              </article>
              <article className="stat-card">
                <span className="stat-icon stat-icon-blue" aria-hidden="true">✓</span>
                <div>
                  <p>Setup status</p>
                  <strong>{onboarding?.completed ? 'Complete' : 'In progress'}</strong>
                  <span>workspace onboarding</span>
                </div>
              </article>
            </section>

            {onboarding && !onboarding.completed && !onboarding.dismissed && (
              <section className="panel" aria-labelledby="dashboard-onboarding-title">
                <div className="panel-heading">
                  <div>
                    <p className="section-kicker">GETTING STARTED</p>
                    <h2 id="dashboard-onboarding-title">Workspace setup checklist</h2>
                  </div>
                  <button
                    type="button"
                    className="secondary"
                    disabled={savingOnboarding}
                    onClick={() => handleOnboardingDismiss(true)}
                  >
                    {savingOnboarding ? 'Saving…' : 'Dismiss'}
                  </button>
                </div>
                <ol className="checklist">
                  {onboarding.steps
                    .filter((step) => !step.completed)
                    .map((step) => (
                      <li className="checklist-step" key={step.id}>
                        <span className="step-indicator" aria-hidden="true" />
                        <div className="step-copy">
                          <h2>{step.title}</h2>
                          <p>{step.description}</p>
                          <Link className="step-link" to={step.href}>Get started →</Link>
                        </div>
                        <span className="step-status">Next step</span>
                      </li>
                    ))}
                </ol>
              </section>
            )}

            {onboarding && !onboarding.completed && onboarding.dismissed && (
              <div className="panel dashboard-banner">
                <span>Your setup checklist is paused.</span>
                <button
                  type="button"
                  className="secondary"
                  disabled={savingOnboarding}
                  onClick={() => handleOnboardingDismiss(false)}
                >
                  {savingOnboarding ? 'Resuming…' : 'Resume setup checklist'}
                </button>
              </div>
            )}

            <section className="panel" aria-labelledby="dashboard-workspaces-title">
              <div className="panel-heading">
                <div>
                  <p className="section-kicker">WORKSPACES</p>
                  <h2 id="dashboard-workspaces-title">Organizations &amp; projects</h2>
                </div>
                <Link className="text-link" to="/organizations/new">Manage organizations →</Link>
              </div>

              {organizations.length === 0 ? (
                <div className="onboarding-message">
                  <p>You haven’t joined or created an organization yet.</p>
                  <Link className="primary button" to="/organizations/new">
                    Create or join an organization →
                  </Link>
                </div>
              ) : (
                <ul className="workspace-org-list">
                  {organizations.map((org) => {
                    const projects = projectsByOrg[org.id] || [];
                    return (
                      <li className="workspace-org-card" key={org.id}>
                        <div className="workspace-org-header">
                          <strong>{org.name}</strong>
                          <span>{org.role}</span>
                        </div>
                        {projects.length === 0 ? (
                          <p className="workspace-empty-projects">
                            No projects yet. <Link to="/projects/new">Create your first project →</Link>
                          </p>
                        ) : (
                          <ul className="workspace-project-links">
                            {projects.map((project) => (
                              <li key={project.id}>
                                <Link to={`/projects/${project.id}`}>{project.name}</Link>
                                <span className="workspace-project-actions">
                                  <Link to={`/projects/${project.id}`}>Overview</Link>
                                  <Link to={`/projects/${project.id}/board`}>Board</Link>
                                  <Link to={`/projects/${project.id}/import`}>Import</Link>
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section className="panel" aria-labelledby="dashboard-security-title">
              <div className="panel-heading">
                <div>
                  <p className="section-kicker">ACCOUNT</p>
                  <h2 id="dashboard-security-title">Account &amp; security</h2>
                </div>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => setShowPasswordForm((open) => !open)}
                >
                  {showPasswordForm ? 'Close' : 'Change password'}
                </button>
              </div>
              <p className="project-description">Signed in as <strong>{user?.email}</strong>.</p>

              {showPasswordForm && (
                <form className="product-form" onSubmit={handlePasswordSubmit}>
                  <label>
                    Current password
                    <input
                      required
                      type="password"
                      autoComplete="current-password"
                      value={currentPassword}
                      onChange={(event) => setCurrentPassword(event.target.value)}
                    />
                  </label>
                  <label>
                    New password (at least 12 characters)
                    <input
                      required
                      type="password"
                      minLength={12}
                      maxLength={72}
                      autoComplete="new-password"
                      value={newPassword}
                      onChange={(event) => setNewPassword(event.target.value)}
                    />
                  </label>
                  {passwordStatus.error && (
                    <p className="form-error" role="alert">{passwordStatus.error}</p>
                  )}
                  {passwordStatus.message && (
                    <p role="status">{passwordStatus.message}</p>
                  )}
                  <button type="submit" className="primary button" disabled={passwordStatus.saving}>
                    {passwordStatus.saving ? 'Updating…' : 'Update password'}
                  </button>
                </form>
              )}
            </section>
          </>
        )}
      </main>
      <footer className="app-footer">DevFlow · Collaborative Project Management</footer>
    </div>
  );
}
