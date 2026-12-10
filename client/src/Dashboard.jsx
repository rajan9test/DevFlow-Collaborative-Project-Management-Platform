import { useEffect, useMemo, useState } from 'react';
import './Dashboard.css';

const SAMPLE_SUMMARY = {
  projects: 24,
  tasks: 186,
  completedTasks: 124,
  overdueTasks: 12,
  weeklyActivity: [
    { day: 'Mon', completed: 18, created: 12 },
    { day: 'Tue', completed: 24, created: 16 },
    { day: 'Wed', completed: 20, created: 22 },
    { day: 'Thu', completed: 32, created: 18 },
    { day: 'Fri', completed: 27, created: 24 },
    { day: 'Sat', completed: 35, created: 14 },
    { day: 'Sun', completed: 29, created: 19 },
  ],
  taskStatus: [
    { label: 'Completed', value: 124, color: '#7c9cff' },
    { label: 'In progress', value: 38, color: '#42c6d5' },
    { label: 'To do', value: 18, color: '#a78bfa' },
    { label: 'Blocked', value: 6, color: '#f59eae' },
  ],
  projectsProgress: [
    { name: 'Website redesign', owner: 'Olivia Rhye', progress: 85, color: '#7c9cff' },
    { name: 'Mobile application', owner: 'Phoenix Baker', progress: 68, color: '#42c6d5' },
    { name: 'API integration', owner: 'Lana Steiner', progress: 52, color: '#a78bfa' },
    { name: 'Design system', owner: 'Demi Wilkinson', progress: 35, color: '#f0b76a' },
  ],
  recentActivity: [
    { initials: 'OR', name: 'Olivia Rhye', action: 'completed', target: 'Homepage wireframes', time: '12 min ago', tone: 'violet' },
    { initials: 'PB', name: 'Phoenix Baker', action: 'created', target: 'Mobile onboarding flow', time: '38 min ago', tone: 'cyan' },
    { initials: 'LS', name: 'Lana Steiner', action: 'commented on', target: 'API integration', time: '1 hr ago', tone: 'pink' },
    { initials: 'DW', name: 'Demi Wilkinson', action: 'moved', target: 'Design system to review', time: '2 hrs ago', tone: 'amber' },
  ],
};

function Icon({ name, size = 18 }) {
  const paths = {
    grid: <><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>,
    folder: <><path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H10l2 2h6.5A2.5 2.5 0 0 1 21 9.5v8a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z" /></>,
    check: <><path d="m5 12 4 4L19 6" /></>,
    chart: <><path d="M4 19V5M4 19h17" /><path d="m7 15 4-4 3 2 6-7" /></>,
    settings: <><circle cx="12" cy="12" r="3" /><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.6a8 8 0 0 1-1.7 1l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.7-1l-1.7.6-1.4-2.4 1.4-1.1a7 7 0 0 1 0-2l-1.4-1.1 1.4-2.4 1.7.6a8 8 0 0 1 1.7-1l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.7 1l1.7-.6 1.4 2.4-1.4 1.1a7 7 0 0 1 0 2Z" /></>,
    bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" /><path d="M10 21h4" /></>,
    search: <><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 5 5" /></>,
    arrow: <><path d="M5 12h14M13 6l6 6-6 6" /></>,
    refresh: <><path d="M20 7v5h-5M4 17v-5h5" /><path d="M5.5 9A7 7 0 0 1 18 6l2 6M4 12l2 6a7 7 0 0 0 12.5-3" /></>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

function MetricCard({ label, value, change, note, icon, tone }) {
  return (
    <article className="analytics-metric">
      <div className="metric-topline">
        <span>{label}</span>
        <span className={`metric-icon ${tone}`}><Icon name={icon} /></span>
      </div>
      <div className="metric-value">{value.toLocaleString()}</div>
      <div className="metric-foot"><span className="metric-change">↗ {change}</span><span>{note}</span></div>
    </article>
  );
}

function ActivityChart({ data }) {
  const max = Math.max(...data.flatMap((item) => [item.completed, item.created])) + 8;
  const points = (key) => data.map((item, index) => {
    const x = 36 + index * 62;
    const y = 172 - (item[key] / max) * 142;
    return `${x},${y}`;
  }).join(' ');
  return (
    <div className="activity-chart">
      <div className="chart-legend"><span><i className="legend-dot completed-dot" />Completed</span><span><i className="legend-dot created-dot" />Created</span></div>
      <svg viewBox="0 0 440 210" role="img" aria-label="Weekly tasks completed and created line chart">
        {[30, 75, 120, 165].map((y) => <line key={y} x1="28" x2="420" y1={y} y2={y} className="chart-gridline" />)}
        <polyline points={points('created')} className="chart-line created-line" />
        <polyline points={points('completed')} className="chart-line completed-line" />
        {data.map((item, index) => <g key={item.day}><circle cx={36 + index * 62} cy={172 - (item.completed / max) * 142} r="3.5" className="chart-point completed-point" /><text x={36 + index * 62} y="198" textAnchor="middle" className="chart-axis-label">{item.day}</text></g>)}
      </svg>
    </div>
  );
}

function StatusChart({ items }) {
  const total = items.reduce((sum, item) => sum + item.value, 0);
  let offset = 0;
  const segments = items.map((item) => {
    const segment = { ...item, offset, dash: (item.value / total) * 251.2 };
    offset += segment.dash;
    return segment;
  });
  return (
    <div className="status-chart-wrap">
      <div className="donut-chart">
        <svg viewBox="0 0 110 110" role="img" aria-label="Task status distribution">
          <circle cx="55" cy="55" r="40" className="donut-track" />
          {segments.map((item) => <circle key={item.label} cx="55" cy="55" r="40" fill="none" stroke={item.color} strokeWidth="11" strokeDasharray={`${item.dash} 251.2`} strokeDashoffset={-item.offset} transform="rotate(-90 55 55)" />)}
        </svg>
        <div className="donut-center"><strong>{total}</strong><span>Total tasks</span></div>
      </div>
      <div className="status-legend">{items.map((item) => <div className="status-legend-row" key={item.label}><span><i style={{ background: item.color }} />{item.label}</span><strong>{item.value}</strong></div>)}</div>
    </div>
  );
}

function LoadingState() {
  return <div className="analytics-skeleton" aria-label="Loading analytics"><div className="skeleton-row">{[1, 2, 3, 4].map((item) => <div className="skeleton-card" key={item} />)}</div><div className="skeleton-row"><div className="skeleton-panel" /><div className="skeleton-panel" /></div></div>;
}

function DashboardContent({ summary }) {
  if (!summary || !summary.projects) {
    return <div className="analytics-state"><div className="state-symbol">◌</div><h2>No analytics to show yet</h2><p>Once your workspace has projects and tasks, your team activity will appear here.</p><button className="analytics-button" onClick={() => window.location.reload()}>Refresh dashboard</button></div>;
  }
  return (
    <>
      <section className="analytics-metrics">
        <MetricCard label="Total projects" value={summary.projects} change="+12.5%" note="vs. last month" icon="folder" tone="violet" />
        <MetricCard label="Total tasks" value={summary.tasks} change="+8.2%" note="vs. last month" icon="check" tone="cyan" />
        <MetricCard label="Tasks completed" value={summary.completedTasks} change="+16.4%" note="vs. last month" icon="chart" tone="green" />
        <MetricCard label="Overdue tasks" value={summary.overdueTasks} change="-4.3%" note="vs. last month" icon="bell" tone="amber" />
      </section>
      <section className="analytics-chart-grid">
        <article className="analytics-panel activity-panel">
          <div className="panel-heading"><div><h2>Task activity</h2><p>Tasks created and completed this week</p></div><span className="panel-period">Last 7 days⌄</span></div>
          <ActivityChart data={summary.weeklyActivity} />
        </article>
        <article className="analytics-panel status-panel">
          <div className="panel-heading"><div><h2>Task distribution</h2><p>Breakdown by current status</p></div><button className="more-button" aria-label="More task distribution options">···</button></div>
          <StatusChart items={summary.taskStatus} />
        </article>
      </section>
      <section className="analytics-bottom-grid">
        <article className="analytics-panel projects-panel">
          <div className="panel-heading"><div><h2>Project progress</h2><p>Progress across active projects</p></div><button className="text-action">View all <Icon name="arrow" size={14} /></button></div>
          <div className="project-progress-list">{summary.projectsProgress.map((project) => <div className="project-progress" key={project.name}><div className="project-progress-info"><div><strong>{project.name}</strong><span>{project.owner}</span></div><b>{project.progress}%</b></div><div className="progress-track"><span style={{ width: `${project.progress}%`, background: project.color }} /></div></div>)}</div>
        </article>
        <article className="analytics-panel recent-panel">
          <div className="panel-heading"><div><h2>Recent activity</h2><p>Latest updates from your team</p></div><button className="more-button" aria-label="More recent activity options">···</button></div>
          <div className="recent-list">{summary.recentActivity.map((activity, index) => <div className="recent-item" key={`${activity.name}-${index}`}><span className={`activity-avatar ${activity.tone}`}>{activity.initials}</span><div className="recent-copy"><p><strong>{activity.name}</strong> {activity.action} <b>{activity.target}</b></p><span>{activity.time}</span></div></div>)}</div>
        </article>
      </section>
      <p className="analytics-disclaimer">Illustrative sample data · Connect the analytics summary API to display live workspace metrics.</p>
    </>
  );
}

export default function Dashboard() {
  const [status, setStatus] = useState('loading');
  const [summary, setSummary] = useState(null);
  const [loadError, setLoadError] = useState('');

  const loadSummary = () => {
    setStatus('loading');
    setLoadError('');
    // UI-only placeholder. Replace this promise with the analytics summary API call.
    Promise.resolve(SAMPLE_SUMMARY)
      .then((data) => {
        setSummary(data);
        setStatus(data ? 'success' : 'empty');
      })
      .catch(() => {
        setLoadError('We could not load your workspace analytics. Please try again.');
        setStatus('error');
      });
  };

  useEffect(() => { loadSummary(); }, []);

  const headingDate = useMemo(() => new Intl.DateTimeFormat('en', { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date()), []);

  return (
    <main className="analytics-shell">
      <aside className="analytics-sidebar">
        <a className="analytics-brand" href="/"><span className="brand-mark">◈</span> DevFlow</a>
        <div className="workspace-switcher"><span className="workspace-avatar">D</span><span><strong>Design workspace</strong><small>Free plan</small></span><span className="switch-chevron">⌄</span></div>
        <p className="sidebar-label">WORKSPACE</p>
        <nav className="analytics-nav" aria-label="Main navigation">
          <a href="/"><Icon name="grid" />Overview</a><a href="#projects"><Icon name="folder" />Projects</a><a href="#tasks"><Icon name="check" />My tasks</a><a className="active" href="/analytics"><Icon name="chart" />Analytics</a>
        </nav>
        <div className="sidebar-bottom"><a href="#settings"><Icon name="settings" />Settings</a><div className="profile-row"><span className="profile-avatar">PB</span><span><strong>Pooja Bhogavalli</strong><small>Workspace member</small></span><span className="profile-menu">···</span></div></div>
      </aside>
      <section className="analytics-main">
        <header className="analytics-topbar"><div className="breadcrumb">Workspace <span>/</span> <strong>Analytics</strong></div><div className="topbar-actions"><button className="icon-button" aria-label="Search"><Icon name="search" /></button><button className="icon-button notification-button" aria-label="Notifications"><Icon name="bell" /><i /></button><span className="topbar-avatar">PB</span></div></header>
        <div className="analytics-content">
          <div className="analytics-page-heading"><div><p className="analytics-date">{headingDate}</p><h1>Analytics overview</h1><p className="analytics-subtitle">Track your team's progress and get a clear picture of your work.</p></div><button className="analytics-button refresh-button" onClick={loadSummary}><Icon name="refresh" size={16} /> Refresh</button></div>
          {status === 'loading' && <LoadingState />}
          {status === 'error' && <div className="analytics-state error-state"><div className="state-symbol">!</div><h2>Something went wrong</h2><p>{loadError}</p><button className="analytics-button" onClick={loadSummary}>Try again</button></div>}
          {(status === 'success' || status === 'empty') && <DashboardContent summary={status === 'empty' ? null : summary} />}
        </div>
      </section>
    </main>
  );
}
