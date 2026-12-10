import { Link } from 'react-router-dom';
import { TASK_STATUSES } from './projectService.js';

export default function TaskSummary({ projectId, stats }) {
  return (
    <>
      {stats.total === 0 ? (
        <p className="empty-state">No tasks yet. Open the board to start planning.</p>
      ) : (
        <>
          <ul className="task-count-list">
            {TASK_STATUSES.map(({ id, label }) => (
              <li key={id}>
                <span className={`task-count-icon task-count-${id}`} aria-hidden="true" />
                <span>{label}</span>
                <strong>{stats.statusCounts[id]}</strong>
              </li>
            ))}
          </ul>
          <div className="task-summary-total">
            <span>Tasks across this project</span>
            <strong>{stats.total}</strong>
          </div>
          {stats.overdue > 0 && (
            <p className="overdue-summary" role="status">
              {stats.overdue} overdue {stats.overdue === 1 ? 'task' : 'tasks'}
            </p>
          )}
        </>
      )}
      <Link className="text-link" to={`/projects/${projectId}/board`}>Go to project board <span aria-hidden="true">→</span></Link>
    </>
  );
}
