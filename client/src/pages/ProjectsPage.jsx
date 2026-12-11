import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import FilterControls from '../features/savedViews/FilterControls.jsx';
import { useUrlFilters } from '../features/savedViews/useUrlFilters.js';
import { matchesProject } from '../features/savedViews/filters.js';
import { ApiError, getStoredToken } from '../lib/api.js';
import { getAllOrganizationProjects, getOrganizations } from '../features/projects/projectListApi.js';
import './ProjectsPage.css';

function ProjectCard({ project }) {
  return (
    <article className="projects-card">
      <div className="projects-card-heading">
        <h2><Link to={`/projects/${project.id}`}>{project.name}</Link></h2>
        <span className={`projects-status projects-status-${String(project.status || 'unknown').toLowerCase()}`}>{String(project.status || 'Unknown').replaceAll('_', ' ')}</span>
      </div>
      <p>{project.description || 'No description added yet.'}</p>
      {project.createdAt && <time dateTime={project.createdAt}>Created {new Date(project.createdAt).toLocaleDateString()}</time>}
      <div className="projects-card-actions">
        <Link to={`/projects/${project.id}`}>Overview</Link>
        <Link to={`/projects/${project.id}/board`}>Open board</Link>
      </div>
    </article>
  );
}

export default function ProjectsPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { filters, valid, invalid, applyFilters } = useUrlFilters('PROJECT');
  const [organizations, setOrganizations] = useState([]);
  const [organizationId, setOrganizationId] = useState('');
  const [projects, setProjects] = useState([]);
  const [loadedOrganization, setLoadedOrganization] = useState('');
  const [loadingOrganizations, setLoadingOrganizations] = useState(true);
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [hasLoadedProjects, setHasLoadedProjects] = useState(false);
  const [error, setError] = useState('');
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    if (!getStoredToken()) {
      navigate('/login?next=/projects', { replace: true });
      return undefined;
    }
    const controller = new AbortController();
    let active = true;
    getOrganizations()
      .then((items) => {
        if (!active) return;
        setOrganizations(items);
        setOrganizationId((current) => current || items[0]?.id || '');
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          navigate('/login?next=/projects', { replace: true });
          return;
        }
        setError(err.message || 'Unable to load organizations');
      })
      .finally(() => { if (active) setLoadingOrganizations(false); });
    return () => { active = false; controller.abort(); };
  }, [navigate, retryCount]);

  useEffect(() => {
    if (!organizationId) { setProjects([]); setLoadedOrganization(''); setHasLoadedProjects(false); return undefined; }
    const controller = new AbortController();
    let active = true;
    setLoadingProjects(true);
    setHasLoadedProjects(false);
    setError('');
    getAllOrganizationProjects(organizationId, { signal: controller.signal })
      .then((items) => { if (active) { setProjects(items); setLoadedOrganization(organizationId); setHasLoadedProjects(true); } })
      .catch((err) => {
        if (!active || err.name === 'AbortError') return;
        if (err instanceof ApiError && err.status === 401) {
          navigate('/login?next=/projects', { replace: true });
          return;
        }
        setError(err.message || 'Unable to load projects');
        setProjects([]);
        setHasLoadedProjects(true);
      })
      .finally(() => { if (active) setLoadingProjects(false); });
    return () => { active = false; controller.abort(); };
  }, [organizationId, navigate, retryCount]);

  const currentProjects = loadedOrganization === organizationId ? projects : [];
  const visibleProjects = valid ? currentProjects.filter(project => matchesProject(project, filters)) : [];

  return (
    <main className="projects-page">
      <header className="projects-page-header">
        <div><p className="eyebrow">YOUR WORKSPACE</p><h1>Projects</h1><p>Browse projects across your organizations.</p></div>
        <Link className="button button-primary" to="/projects/new">Create project</Link>
      </header>
      {!loadingOrganizations && organizations.length > 0 && (
        <label className="projects-org-select">Organization
          <select value={organizationId} onChange={(event) => setOrganizationId(event.target.value)}>
            {organizations.map((org) => <option key={org.id} value={org.id}>{org.name}</option>)}
          </select>
        </label>
      )}
      {loadingOrganizations && <p role="status">Loading organizations…</p>}
      {!loadingOrganizations && organizations.length === 0 && !error && (
        <section className="projects-empty"><h2>No organization yet</h2><p>Create or join a workspace to manage projects.</p><Link to="/organizations/new">Set up a workspace</Link></section>
      )}
      {organizationId && <FilterControls key={organizationId + location.search} scope="PROJECT" filters={filters} invalid={invalid} onApply={applyFilters} />}
      {loadingProjects && <p role="status">Loading projects…</p>}
      {error && <section className="projects-empty" role="alert"><h2>Could not load projects</h2><p>{error}</p><button type="button" className="button button-primary" onClick={() => setRetryCount((count) => count + 1)}>Try again</button></section>}
      {!loadingProjects && hasLoadedProjects && !error && organizationId && loadedOrganization === organizationId && currentProjects.length === 0 && (
        <section className="projects-empty"><h2>No projects in this organization</h2><p>Create the first project to start organizing work.</p><Link to="/projects/new">Create a project</Link></section>
      )}
      {!loadingProjects && !error && currentProjects.length > 0 && valid && visibleProjects.length === 0 && <p role="status">No projects match the current filters.</p>}
      {!loadingProjects && !error && visibleProjects.length > 0 && (
        <section className="projects-grid" aria-label="Projects">
          {visibleProjects.map((project) => <ProjectCard key={project.id} project={project} />)}
        </section>
      )}
    </main>
  );
}
