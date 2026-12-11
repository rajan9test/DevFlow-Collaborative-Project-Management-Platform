import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useOptionalPreferences } from '../../context/usePreferences.js';
import TaskDetailDrawer from '../tasks/TaskDetailDrawer.jsx';
import MilestoneList from './MilestoneList.jsx';
import ProjectStats from './ProjectStats.jsx';
import TaskSummary from './TaskSummary.jsx';
import { formatProjectDate, getTaskStats, getUpcomingTasks, isTaskOverdue } from './projectService.js';

export default function ProjectOverview({ project, onRefresh }) {
  const preferences = useOptionalPreferences();
  const stats = getTaskStats(project.tasks);
  const openTasks = getUpcomingTasks(project.tasks);
  const [selectedTaskId, setSelectedTaskId] = useState(null);
  const selectedTask = project.tasks.find((task) => task.id === selectedTaskId) || null;

  return (
    <div className="project-page">
      <nav className="breadcrumbs" aria-label="Breadcrumb">
        <Link to="/">Workspace</Link><span aria-hidden="true">/</span><span aria-current="page">{project.name}</span>
      </nav>

      <section className="project-heading" aria-labelledby="project-title">
        <div>
          <p className="eyebrow">PROJECT OVERVIEW</p>
          <div className="title-line">
            <h1 id="project-title">{project.name}</h1>
            <span className={`project-status project-status-${project.status.toLowerCase()}`}>
              <span aria-hidden="true" />{project.status}
            </span>
          </div>
          <p className="project-description">{project.description || 'No description has been added for this project yet.'}</p>
        </div>
        <div className="project-heading-actions">
          <Link className="secondary" to={`/projects/${project.id}/import`}>
            Import tasks
          </Link>
          <Link className="primary board-button" to={`/projects/${project.id}/board`}>
            Open project board <span aria-hidden="true">→</span>
          </Link>
        </div>
      </section>

      <ProjectStats stats={stats} />

      <div className="overview-grid">
        <section className="panel milestones-panel" aria-labelledby="milestones-title">
          <div className="panel-heading">
            <div><p className="section-kicker">PROJECT TIMELINE</p><h2 id="milestones-title">Milestones</h2></div>
            <span className="section-count">
              {project.milestones === null ? 'Tracking unavailable' : `${project.milestones.length} milestones`}
            </span>
          </div>
          <MilestoneList milestones={project.milestones} tasks={project.tasks} />
        </section>

        <section className="panel task-panel" aria-labelledby="task-summary-title">
          <div className="panel-heading">
            <div><p className="section-kicker">WORKLOAD</p><h2 id="task-summary-title">Task summary</h2></div>
            <span className="section-icon" aria-hidden="true">▦</span>
          </div>
          <TaskSummary projectId={project.id} stats={stats} />
        </section>
      </div>

      <section className="panel upcoming-panel" aria-labelledby="upcoming-title">
        <div className="panel-heading">
          <div><p className="section-kicker">NEXT UP</p><h2 id="upcoming-title">Open tasks</h2></div>
          <Link className="text-link" to={`/projects/${project.id}/board`}>View all tasks <span aria-hidden="true">→</span></Link>
        </div>
        {openTasks.length === 0 ? (
          <p className="empty-state">
            {stats.total === 0 ? 'No tasks have been added to this project yet.' : 'All project tasks are complete.'}
          </p>
        ) : (
          <ul className="upcoming-list">
            {openTasks.map((task) => {
              const overdue = isTaskOverdue(task);
              return (
                <li key={task.id}>
                  <button
                    type="button"
                    className="upcoming-task-trigger"
                    onClick={() => setSelectedTaskId(task.id)}
                  >
                    <span className={`task-dot task-dot-${task.status.toLowerCase().replace(' ', '-')}`} aria-hidden="true" />
                    <span className="upcoming-task-title">{task.title}</span>
                    <span className={`priority-label priority-${(task.priority || 'unspecified').toLowerCase()}`}>
                      {task.priority || 'Unspecified'}
                    </span>
                    <span className="upcoming-assignee">
                      {task.initials && <span className="assignee-avatar" aria-hidden="true">{task.initials}</span>}
                      {task.assignee || 'Unassigned'}
                    </span>
                    {task.dueDate ? (
                      <time className={`upcoming-date${overdue ? ' overdue-date' : ''}`} dateTime={task.dueDate}>
                        {overdue ? 'Overdue · ' : ''}{formatProjectDate(task.dueDate, preferences)}
                      </time>
                    ) : <span className="upcoming-date">No due date</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {selectedTask && (
        <TaskDetailDrawer
          project={project}
          task={selectedTask}
          onClose={() => setSelectedTaskId(null)}
          onTaskChanged={onRefresh}
        />
      )}
    </div>
  );
}
