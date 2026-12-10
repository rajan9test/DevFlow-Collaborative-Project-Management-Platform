import { LabelBadge } from './LabelBadge';

const STATUS_LABELS = {
  TODO: 'To Do',
  IN_PROGRESS: 'In Progress',
  IN_REVIEW: 'In Review',
  DONE: 'Done'
};

/**
 * Displays a task card with status, priority, description, and assigned label badges.
 */
export function TaskCard({ task, onEdit, onDelete, onStatusChange, onRemoveLabel }) {
  return (
    <article className="task-card">
      <div className="task-card__top">
        <span className={`priority-pill priority-pill--${task.priority.toLowerCase()}`}>
          {task.priority}
        </span>
        <select
          className="status-select"
          value={task.status}
          aria-label={`Change status for ${task.title}`}
          onChange={(e) => onStatusChange(task.id, e.target.value)}
        >
          {Object.entries(STATUS_LABELS).map(([value, text]) => (
            <option key={value} value={value}>
              {text}
            </option>
          ))}
        </select>
      </div>

      <h3 className="task-card__title">{task.title}</h3>
      {task.description ? <p className="task-card__desc">{task.description}</p> : null}

      <div className="task-card__labels" aria-label="Assigned labels">
        {task.labels && task.labels.length > 0 ? (
          task.labels.map((label) => (
            <LabelBadge
              key={label.id}
              label={label}
              onRemove={(removed) => onRemoveLabel(task.id, removed.id)}
            />
          ))
        ) : (
          <span className="task-card__no-labels">No labels</span>
        )}
      </div>

      <div className="task-card__footer">
        <span className="task-card__meta">
          {task.dueDate ? `Due ${task.dueDate.slice(0, 10)}` : `Updated ${task.updatedAt.slice(0, 10)}`}
        </span>
        <div className="task-card__actions">
          <button type="button" className="btn-ghost btn-sm" onClick={() => onEdit(task)}>
            Edit
          </button>
          <button
            type="button"
            className="btn-ghost btn-sm btn-danger-text"
            onClick={() => onDelete(task.id)}
          >
            Delete
          </button>
        </div>
      </div>
    </article>
  );
}
