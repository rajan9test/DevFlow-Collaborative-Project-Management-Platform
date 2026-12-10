import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { getStoredToken } from '../../lib/api.js';
import {
  acceptInvitation,
  createInvitation,
  createOrganization,
  createProject,
  getOrganizationProjects,
  getOrganizations,
} from './api.js';
import './onboarding.css';

function Layout({ title, children }) {
  const signedIn = Boolean(getStoredToken());
  return (
    <main className="onboarding-shell">
      <nav className="onboarding-nav">
        <Link className="brand" to={signedIn ? '/dashboard' : '/'}>◈ DevFlow</Link>
        <div className="actions">
          {signedIn && <Link to="/dashboard">Dashboard</Link>}
          <Link to="/onboarding">Getting started</Link>
        </div>
      </nav>
      <section className="onboarding-content">
        <p className="eyebrow">WORKSPACE SETUP</p>
        <h1>{title}</h1>
        {children}
      </section>
    </main>
  );
}

function AuthRequiredNotice({ error }) {
  const location = useLocation();
  if (!error) return null;
  const isAuthError = /authentication required|invalid or expired|sign in/i.test(error);
  return (
    <div className="onboarding-message" role="alert">
      <p className="form-error">{error}</p>
      {isAuthError && (
        <Link className="primary button" to={`/login?next=${encodeURIComponent(location.pathname)}`}>
          Sign in to continue →
        </Link>
      )}
    </div>
  );
}

export function OrganizationPage() {
  const [items, setItems] = useState([]);
  const [projectsByOrg, setProjectsByOrg] = useState({});
  const [name, setName] = useState('');
  const [invite, setInvite] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const orgs = await getOrganizations();
      setItems(orgs);
      const entries = await Promise.all(
        orgs.map(async (org) => {
          try {
            return [org.id, await getOrganizationProjects(org.id)];
          } catch {
            return [org.id, []];
          }
        })
      );
      setProjectsByOrg(Object.fromEntries(entries));
      setError('');
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function submit(e, join) {
    e.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      if (join) {
        let token = invite.trim();
        try {
          token = new URL(token).searchParams.get('token') || token;
        } catch {
          /* The pasted value may already be a raw invitation token. */
        }
        await acceptInvitation(token);
        setInvite('');
        setNotice('You joined the organization.');
      } else {
        await createOrganization(name);
        setName('');
        setNotice('Organization created.');
      }
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Layout title="Create or join an organization">
      <p className="onboarding-intro">Organizations keep your team’s projects and members together.</p>
      <AuthRequiredNotice error={error} />
      {notice && <p role="status">{notice}</p>}
      <form className="product-form" onSubmit={(e) => submit(e, false)}>
        <h2>Create a new organization</h2>
        <label>
          Organization name
          <input required maxLength="100" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <button className="primary button" disabled={saving}>Create organization</button>
      </form>
      <form className="product-form" onSubmit={(e) => submit(e, true)}>
        <h2>Join an organization</h2>
        <label>
          Invitation link or token
          <input required value={invite} onChange={(e) => setInvite(e.target.value)} />
        </label>
        <button className="secondary button" disabled={saving}>Accept invitation</button>
      </form>
      <h2>Your organizations &amp; projects</h2>
      {loading ? (
        <p role="status">Loading organizations…</p>
      ) : items.length ? (
        <ul className="workspace-org-list">
          {items.map((org) => {
            const orgProjects = projectsByOrg[org.id] || [];
            return (
              <li className="workspace-org-card" key={org.id}>
                <div className="workspace-org-header">
                  <strong>{org.name}</strong>
                  <span>{org.role}</span>
                </div>
                {orgProjects.length ? (
                  <ul className="workspace-project-links">
                    {orgProjects.map((project) => (
                      <li key={project.id}>
                        <Link to={`/projects/${project.id}`}>{project.name}</Link>
                        <span className="workspace-project-actions">
                          <Link to={`/projects/${project.id}/board`}>Board</Link>
                          <Link to={`/projects/${project.id}/import`}>Import</Link>
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="workspace-empty-projects">
                    No projects yet. <Link to="/projects/new">Create one →</Link>
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p>You have not joined any organizations yet.</p>
      )}
      <div className="actions">
        <Link className="step-link" to="/projects/new">Create a project →</Link>
        <Link className="step-link" to="/team/invite">Invite teammates →</Link>
        <Link className="step-link" to="/onboarding">Back to checklist</Link>
      </div>
    </Layout>
  );
}

export function ProjectPage() {
  const [items, setItems] = useState([]);
  const [organizationId, setOrganizationId] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [createdProject, setCreatedProject] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getOrganizations()
      .then((x) => {
        setItems(x);
        setOrganizationId(x[0]?.id || '');
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  async function submit(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const project = await createProject({ organizationId, name, description });
      setCreatedProject(project);
      setName('');
      setDescription('');
      setNotice('Project created.');
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Layout title="Create a project">
      <AuthRequiredNotice error={error} />
      {notice && (
        <div role="status" className="onboarding-message">
          <p>{notice}</p>
          {createdProject?.id && (
            <div className="actions">
              <Link className="primary button" to={`/projects/${createdProject.id}`}>
                Open {createdProject.name} →
              </Link>
              <Link className="secondary button" to={`/projects/${createdProject.id}/board`}>
                Open board
              </Link>
            </div>
          )}
        </div>
      )}
      {loading ? (
        <p role="status">Loading organizations…</p>
      ) : !items.length ? (
        <div className="onboarding-message">
          <p>Create or join an organization first.</p>
          <Link to="/organizations/new">Set up an organization</Link>
        </div>
      ) : (
        <form className="product-form" onSubmit={submit}>
          <label>
            Organization
            <select required value={organizationId} onChange={(e) => setOrganizationId(e.target.value)}>
              {items.map((o) => (
                <option key={o.id} value={o.id}>{o.name}</option>
              ))}
            </select>
          </label>
          <label>
            Project name
            <input required maxLength="120" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            Description
            <textarea rows="4" maxLength="500" value={description} onChange={(e) => setDescription(e.target.value)} />
          </label>
          <button className="primary button" disabled={saving}>
            {saving ? 'Creating…' : 'Create project'}
          </button>
        </form>
      )}
      <div className="actions">
        <Link className="step-link" to="/organizations/new">View organizations &amp; projects</Link>
        <Link className="step-link" to="/onboarding">Back to checklist</Link>
      </div>
    </Layout>
  );
}

export function InvitePage() {
  const [items, setItems] = useState([]);
  const [organizationId, setOrganizationId] = useState('');
  const [email, setEmail] = useState('');
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getOrganizations()
      .then((x) => {
        setItems(x);
        setOrganizationId(x[0]?.id || '');
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  async function submit(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    setUrl('');
    try {
      setUrl((await createInvitation(organizationId, email)).inviteUrl);
      setEmail('');
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      setError('Copy unavailable. Select and copy the link instead.');
    }
  }

  return (
    <Layout title="Invite teammates">
      <AuthRequiredNotice error={error} />
      {loading ? (
        <p role="status">Loading organizations…</p>
      ) : !items.length ? (
        <div className="onboarding-message">
          <p>Create or join an organization before inviting teammates.</p>
          <Link to="/organizations/new">Set up an organization</Link>
        </div>
      ) : (
        <form className="product-form" onSubmit={submit}>
          <label>
            Organization
            <select value={organizationId} onChange={(e) => setOrganizationId(e.target.value)}>
              {items.map((o) => (
                <option key={o.id} value={o.id}>{o.name}</option>
              ))}
            </select>
          </label>
          <label>
            Teammate email
            <input type="email" required maxLength="254" value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <button className="primary button" disabled={saving}>
            {saving ? 'Creating invite…' : 'Create invite link'}
          </button>
        </form>
      )}
      {url && (
        <div className="invite-result" role="status">
          <p>Share this invitation link. It expires in seven days.</p>
          <input readOnly value={url} />
          <button className="secondary button" onClick={copy}>Copy link</button>
        </div>
      )}
      <Link className="step-link" to="/onboarding">Back to checklist</Link>
    </Layout>
  );
}

export function InvitationAcceptPage() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const [state, setState] = useState({ loading: true, error: '', organization: null });

  useEffect(() => {
    if (!token) {
      setState({ loading: false, error: 'Invitation token is missing.', organization: null });
      return;
    }
    acceptInvitation(token)
      .then((organization) => setState({ loading: false, error: '', organization }))
      .catch((e) => setState({ loading: false, error: e.message, organization: null }));
  }, [token]);

  return (
    <Layout title="Join your team">
      {state.loading && <p role="status">Checking invitation…</p>}
      {state.error && (
        <div role="alert" className="onboarding-message">
          <p>{state.error}</p>
          <p>Sign in or create an account with the email address this invitation was sent to.</p>
          <div className="actions">
            <Link className="primary button" to={`/login?next=${encodeURIComponent(`/invitations/accept?token=${token}`)}`}>
              Sign in
            </Link>
            <Link className="secondary button" to={`/register?next=${encodeURIComponent(`/invitations/accept?token=${token}`)}`}>
              Create account
            </Link>
          </div>
        </div>
      )}
      {state.organization && (
        <div role="status" className="onboarding-message">
          <h2>You joined {state.organization.name}</h2>
          <div className="actions">
            <Link className="primary button" to="/dashboard">Open dashboard →</Link>
            <Link className="secondary button" to="/organizations/new">Workspaces &amp; projects</Link>
            <Link className="secondary button" to="/onboarding">Continue to checklist</Link>
          </div>
        </div>
      )}
    </Layout>
  );
}
