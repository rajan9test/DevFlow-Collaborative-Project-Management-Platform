import { Link } from 'react-router-dom';
import { formatProjectDate, getBoardColumns, isTaskOverdue } from './projectService.js';

export default function ProjectBoard({ project }) {
  const columns = getBoardColumns(project.tasks);

  return (
    <div className="project-page board-page">
      <nav className="breadcrumbs" aria-label="Breadcrumb">
        <Link to="/">Workspace</Link><span aria-hidden="true">/</span>
        <Link to={`/projects/${project.id}`}>{project.name}</Link><span aria-hidden="true">/</span>
        <span aria-current="page">Board</span>
      </nav>
      <section className="project-heading board-heading" aria-labelledby="board-title">
        <div>
          <p className="eyebrow">PROJECT BOARD</p>
          <h1 id="board-title">{project.name} board</h1>
          <p className="project-description">Track tasks as they move from planning to completion.</p>
        </div>
        <Link className="secondary" to={`/projects/${project.id}`}>← Project overview</Link>
      </section>
      {project.tasks.length === 0 && (
        <p className="empty-state board-no-tasks" role="status">No tasks have been added to this project yet.</p>
      )}
      <div className="board-columns">
        {columns.map((column) => (
          <section className="board-column" key={column.id} aria-labelledby={`column-${column.id}`}>
            <div className="board-column-heading">
              <h2 id={`column-${column.id}`}>{column.label}</h2>
              <span>{column.tasks.length}</span>
            </div>
            {column.tasks.length === 0 ? (
              <p className="empty-state board-empty">No tasks in this column.</p>
            ) : (
              <ul className="board-task-list">
                {column.tasks.map((task) => {
                  const overdue = isTaskOverdue(task);
                  return (
                    <li className="board-task-card" key={task.id}>
                      <div className="board-task-topline">
                        <span className="task-code">{task.id.slice(0, 8).toUpperCase()}</span>
                        <span className={`priority-label priority-${(task.priority || 'unspecified').toLowerCase()}`}>
                          {task.priority || 'Unspecified'}
                        </span>
                      </div>
                      <h3>{task.title}</h3>
                      <div className="board-task-footer">
                        {task.initials && <span className="assignee-avatar" aria-hidden="true">{task.initials}</span>}
                        <span>{task.assignee || 'Unassigned'}</span>
                        {task.dueDate && (
                          <time className={overdue ? 'overdue-date' : ''} dateTime={task.dueDate}>
                            {overdue ? 'Overdue · ' : ''}{formatProjectDate(task.dueDate)}
                          </time>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
