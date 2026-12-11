import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useOptionalPreferences } from '../context/usePreferences.js';
import { ApiError, getStoredToken } from '../lib/api.js';
import { getOrganizations } from '../features/onboarding/api.js';
import { getOrganizationAnalyticsSummary } from '../features/analytics/analyticsApi.js';
import { formatDateTime, formatWeekdayOnly } from '../utils/dateTime.js';
import './AnalyticsDashboard.css';

function Metric({ label, value, detail }) {
  return <article className="analytics-metric"><p>{label}</p><strong>{Number(value || 0).toLocaleString()}</strong><span>{detail}</span></article>;
}

function StatusBreakdown({ items }) {
  const total = items.reduce((sum, item) => sum + item.count, 0);
  if (!total) return <p className="analytics-empty">No tasks have been created in this workspace yet.</p>;
  return <ul className="analytics-status-list">{items.map((item) => (
    <li key={item.status}>
      <div><span>{item.status.replaceAll('_', ' ')}</span><strong>{item.count}</strong></div>
      <span className="analytics-bar"><span style={{ width: `${Math.round((item.count / total) * 100)}%` }} /></span>
    </li>
  ))}</ul>;
}

function WeeklyActivity({ items, preferences }) {
  const max = Math.max(1, ...items.flatMap((item) => [item.created, item.completed]));
  return <div className="analytics-weekly" role="img" aria-label="Daily tasks created and completed during the last seven days">
    {items.map((item) => (
      <div className="analytics-day" key={item.date}>
        <div className="analytics-day-bars">
          <span title={`${item.created} created`} style={{ height: `${Math.max(3, (item.created / max) * 100)}%` }} />
          <span title={`${item.completed} completed`} style={{ height: `${Math.max(3, (item.completed / max) * 100)}%` }} />
        </div>
        <small>{formatWeekdayOnly(item.date, preferences)}</small>
      </div>
    ))}
    <div className="analytics-chart-legend"><span>Created</span><span>Completed</span></div>
  </div>;
}

export default function AnalyticsDashboard() {
  const navigate = useNavigate();
  const preferences = useOptionalPreferences();
  const [organizations, setOrganizations] = useState([]);
  const [organizationId, setOrganizationId] = useState('');
  const [summary, setSummary] = useState(null);
  const [loadingOrganizations, setLoadingOrganizations] = useState(true);
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [error, setError] = useState('');
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    if (!getStoredToken()) {
      navigate('/login?next=/analytics', { replace: true });
      return undefined;
    }
    let active = true;
    getOrganizations()
      .then((items) => {
        if (!active) return;
        setOrganizations(items);
        setOrganizationId(items[0]?.id || '');
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          navigate('/login?next=/analytics', { replace: true });
          return;
        }
        setError(err.message || 'Unable to load organizations');
      })
      .finally(() => { if (active) setLoadingOrganizations(false); });
    return () => { active = false; };
  }, [navigate, retryCount]);

  useEffect(() => {
    if (!organizationId) { setSummary(null); return undefined; }
    const controller = new AbortController();
    let active = true;
    setLoadingSummary(true);
    setError('');
    getOrganizationAnalyticsSummary(organizationId, { signal: controller.signal })
      .then((data) => { if (active) setSummary(data); })
      .catch((err) => {
        if (!active || err.name === 'AbortError') return;
        if (err instanceof ApiError && err.status === 401) {
          navigate('/login?next=/analytics', { replace: true });
          return;
        }
        setError(err.message || 'Unable to load analytics');
        setSummary(null);
      })
      .finally(() => { if (active) setLoadingSummary(false); });
    return () => { active = false; controller.abort(); };
  }, [organizationId, navigate, retryCount]);

  const metrics = summary?.metrics;
  return (
    <main className="analytics-dashboard">
      <header className="analytics-header">
        <div><p className="eyebrow">WORKSPACE INSIGHTS</p><h1>Analytics dashboard</h1><p>Understand project and task progress from live workspace data.</p></div>
        <Link to="/">Back to DevFlow</Link>
      </header>
      {organizations.length > 0 && (
        <label className="analytics-org-select">Organization
          <select value={organizationId} onChange={(event) => setOrganizationId(event.target.value)}>
            {organizations.map((org) => <option key={org.id} value={org.id}>{org.name}</option>)}
          </select>
        </label>
      )}
      {loadingOrganizations && <p role="status">Loading your organizations…</p>}
      {!loadingOrganizations && organizations.length === 0 && !error && (
        <section className="analytics-state"><h2>No organization yet</h2><p>Create or join an organization to see analytics.</p><Link className="button button-primary" to="/organizations/new">Set up a workspace</Link></section>
      )}
      {error && <section className="analytics-state" role="alert"><h2>Analytics unavailable</h2><p>{error}</p><button type="button" className="button button-primary" onClick={() => setRetryCount((count) => count + 1)}>Retry</button></section>}
      {loadingSummary && <p role="status">Loading workspace analytics…</p>}
      {!loadingSummary && summary && metrics && (
        <>
          <section className="analytics-metrics" aria-label="Workspace key performance indicators">
            <Metric label="Projects" value={metrics.projects} detail={`${metrics.activeProjects} active`} />
            <Metric label="Tasks" value={metrics.tasks} detail="Not deleted" />
            <Metric label="Completed" value={metrics.completedTasks} detail="Tasks marked done" />
            <Metric label="Overdue" value={metrics.overdueTasks} detail="Past due and unfinished" />
          </section>
          <section className="analytics-grid">
            <article className="analytics-panel"><h2>Task status</h2><StatusBreakdown items={summary.taskStatuses || []} /></article>
            <article className="analytics-panel"><h2>Weekly activity</h2><WeeklyActivity items={summary.weeklyActivity || []} preferences={preferences} /></article>
          </section>
          <section className="analytics-panel"><h2>Project progress</h2>
            {summary.projects?.length ? <ul className="analytics-projects">{summary.projects.map((project) => (
              <li key={project.id}><div><Link to={`/projects/${project.id}`}>{project.name}</Link><span>{project.completedTasks}/{project.totalTasks} tasks complete</span></div><strong>{project.progress}%</strong><span className="analytics-bar"><span style={{ width: `${project.progress}%` }} /></span></li>
            ))}</ul> : <p className="analytics-empty">No projects in this organization yet.</p>}
          </section>
          <section className="analytics-panel"><h2>Recent task activity</h2>
            {summary.recentActivity?.length ? <ul className="analytics-recent">{summary.recentActivity.map((event) => (
              <li key={event.id}><span>{event.actorName}</span><span>{event.action === 'TASK_CREATED' ? 'created a task' : 'changed task status'}</span><time dateTime={event.createdAt}>{formatDateTime(event.createdAt, preferences)}</time></li>
            ))}</ul> : <p className="analytics-empty">No recent task activity recorded.</p>}
          </section>
        </>
      )}
    </main>
  );
}
