import { useOptionalPreferences } from '../../context/usePreferences.js';
import { formatProjectDate, getMilestoneStats } from './projectService.js';

export default function MilestoneList({ milestones, tasks }) {
  const preferences = useOptionalPreferences();
  if (milestones === null) {
    return <p className="empty-state">Milestone tracking is not available for this project.</p>;
  }

  if (milestones.length === 0) {
    return <p className="empty-state">No milestones are planned for this project yet.</p>;
  }

  return (
    <ol className="milestone-list">
      {milestones.map((milestone) => {
        const stats = getMilestoneStats(milestone, tasks);
        const statusClass = stats.status.toLowerCase().replace(' ', '-');
        return (
          <li className="milestone-item" key={milestone.id}>
            <span className={`milestone-marker milestone-${statusClass}`} aria-hidden="true" />
            <div className="milestone-content">
              <div className="milestone-heading">
                <div>
                  <h3>{milestone.name}</h3>
                  <p>
                    {formatProjectDate(milestone.dueDate, preferences) || 'No due date'}
                    <span aria-hidden="true"> · </span>
                    {stats.completed} of {stats.total} tasks
                  </p>
                </div>
                <span className={`status-label status-${statusClass}`}>{stats.status}</span>
              </div>
              <div className={`mini-progress mini-progress-${statusClass}`} role="progressbar" aria-label={`${milestone.name} progress`} aria-valuenow={stats.progress} aria-valuemin="0" aria-valuemax="100">
                <span style={{ width: `${stats.progress}%` }} />
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
