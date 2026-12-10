import { Link, useParams, useSearchParams } from 'react-router-dom';
import { getStoredToken } from '../../lib/api.js';
import TaskActivityTimeline from './TaskActivityTimeline.jsx';
import { fetchProjectTaskActivity } from './activityApi.js';
import { filterEventsByTask } from './activityFormatters.js';

const DEMO_EVENTS = [
  {
    id: 'evt-1',
    taskId: 'demo-task',
    action: 'TASK_CREATED',
    createdAt: '2026-12-09T09:15:00.000Z',
    actor: { name: 'Ada Lovelace', isActive: true }
  },
  {
    id: 'evt-2',
    taskId: 'demo-task',
    action: 'TASK_ASSIGNED',
    createdAt: '2026-12-09T10:30:00.000Z',
    actor: { name: 'Ada Lovelace', isActive: true },
    metadata: { assignee: { name: 'Grace Hopper', isActive: true } }
  },
  {
    id: 'evt-3',
    taskId: 'demo-task',
    action: 'TASK_UPDATED',
    createdAt: '2026-12-09T12:00:00.000Z',
    actor: { name: 'Grace Hopper', isActive: true },
    metadata: { fields: ['priority', 'dueDate'] }
  },
  {
    id: 'evt-4',
    taskId: 'demo-task',
    action: 'STATUS_CHANGED',
    createdAt: '2026-12-09T14:45:00.000Z',
    actor: { name: 'Grace Hopper', isActive: true },
    metadata: { fromStatus: 'TODO', toStatus: 'IN_PROGRESS' }
  },
  {
    id: 'evt-5',
    taskId: 'demo-task',
    action: 'COMMENT_ADDED',
    createdAt: '2026-12-10T08:10:00.000Z',
    actor: { name: 'Former Teammate', isActive: false }
  }
];

async function fetchDemoActivity({ taskId, page = 1, limit = 3 } = {}) {
  const filtered = filterEventsByTask(DEMO_EVENTS, taskId);
  const start = (page - 1) * limit;
  const items = filtered.slice(start, start + limit);
  const total = filtered.length;
  const totalPages = total === 0 ? 0 : Math.ceil(total / limit);

  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1
    }
  };
}

export default function TaskActivityPage() {
  const { projectId = 'demo-project', taskId = 'demo-task' } = useParams();
  const [searchParams] = useSearchParams();
  const isDemoMode = searchParams.get('demo') === '1';
  const signedIn = Boolean(getStoredToken());

  return (
    <main className="site-shell">
      <header className="site-header">
        <div className="header-inner">
          <Link className="brand" to={signedIn ? '/dashboard' : '/'} aria-label="DevFlow home">
            <span className="brand-mark" aria-hidden="true">d</span>
            <span>devflow<span className="brand-period">.</span></span>
          </Link>
          <nav className="main-nav" aria-label="Activity navigation">
            {signedIn && <Link to="/dashboard">Dashboard</Link>}
            {projectId !== 'demo-project' && (
              <>
                <Link to={`/projects/${encodeURIComponent(projectId)}`}>Project</Link>
                <Link to={`/projects/${encodeURIComponent(projectId)}/board`}>Board</Link>
              </>
            )}
            <Link to="/">Home</Link>
            <Link to="/import">Import tasks</Link>
          </nav>
        </div>
      </header>

      <div className="task-activity-page">
        <div className="task-activity-page-bar">
          <Link
            className="button button-quiet"
            to={projectId !== 'demo-project' ? `/projects/${encodeURIComponent(projectId)}/board` : (signedIn ? '/dashboard' : '/')}
          >
            {projectId !== 'demo-project' ? '← Back to board' : (signedIn ? '← Back to dashboard' : '← Back to home')}
          </Link>
          {!isDemoMode && (
            <Link
              className="button button-quiet"
              to={`/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/activity?demo=1`}
            >
              Preview sample timeline
            </Link>
          )}
        </div>

        <TaskActivityTimeline
          projectId={projectId}
          taskId={taskId}
          fetchActivity={isDemoMode ? fetchDemoActivity : fetchProjectTaskActivity}
          initialLimit={isDemoMode ? 3 : 20}
        />
      </div>
    </main>
  );
}
