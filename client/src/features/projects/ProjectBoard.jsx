import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import FilterControls from '../savedViews/FilterControls.jsx';
import { useUrlFilters } from '../savedViews/useUrlFilters.js';
import { matchesTask } from '../savedViews/filters.js';
import TaskDetailDrawer from '../tasks/TaskDetailDrawer.jsx';
import {
  ALLOWED_STATUS_TRANSITIONS,
  API_TASK_STATUS_OPTIONS,
  createProjectTask,
  formatProjectDate,
  getBoardColumns,
  isTaskOverdue,
  updateTaskStatus,
} from './projectService.js';

export default function ProjectBoard({ project, onRefresh }) {
  const location = useLocation();
  const { filters, valid, invalid, applyFilters } = useUrlFilters('TASK');
  const [boardTasks, setBoardTasks] = useState(project.tasks);
  const [selectedTaskId, setSelectedTaskId] = useState(null);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState('MEDIUM');
  const [dueDate, setDueDate] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [moveError, setMoveError] = useState('');
  const [movingTaskId, setMovingTaskId] = useState(null);
  const [draggedTaskId, setDraggedTaskId] = useState(null);
  const [dropTargetStatus, setDropTargetStatus] = useState(null);

  useEffect(() => {
    setBoardTasks(project.tasks);
  }, [project.tasks]);

  const visibleTasks = valid ? boardTasks.filter(task => matchesTask(task, project.id, filters)) : [];
  const columns = getBoardColumns(visibleTasks);
  const selectedTask = project.tasks.find((task) => task.id === selectedTaskId) || null;
  const isArchived = project.status?.toLowerCase() === 'archived';

  async function handleCreateTask(event) {
    event.preventDefault();
    if (!title.trim() || creating) return;
    setCreating(true);
    setCreateError('');
    try {
      await createProjectTask(project.id, {
        title: title.trim(),
        description: description.trim() || null,
        priority,
        dueDate: dueDate || null,
      });
      setTitle('');
      setDescription('');
      setPriority('MEDIUM');
      setDueDate('');
      setShowCreateForm(false);
      onRefresh?.();
    } catch (reason) {
      setCreateError(reason?.message || 'Could not create task.');
    } finally {
      setCreating(false);
    }
  }

  async function moveTask(taskId, nextStatus) {
    if (movingTaskId || isArchived) return;

    const currentTask = boardTasks.find((task) => task.id === taskId);
    if (!currentTask) return;

    const currentStatus = currentTask.apiStatus
      || API_TASK_STATUS_OPTIONS.find((option) => option.label === currentTask.status)?.value;
    const allowedNext = ALLOWED_STATUS_TRANSITIONS[currentStatus] || [];
    if (!allowedNext.includes(nextStatus)) {
      setMoveError(`A task cannot move from ${currentStatus || currentTask.status} to ${nextStatus}.`);
      return;
    }

    const nextLabel = API_TASK_STATUS_OPTIONS.find((option) => option.value === nextStatus)?.label;
    if (!nextLabel) return;

    setMoveError('');
    setMovingTaskId(taskId);
    setBoardTasks((currentTasks) => currentTasks.map((task) => (
      task.id === taskId ? { ...task, apiStatus: nextStatus, status: nextLabel } : task
    )));

    try {
      await updateTaskStatus(taskId, nextStatus);
      onRefresh?.();
    } catch (reason) {
      setBoardTasks((currentTasks) => currentTasks.map((task) => (
        task.id === taskId ? currentTask : task
      )));
      setMoveError(reason?.message || 'Could not move this task. Your change was rolled back.');
    } finally {
      setMovingTaskId(null);
      setDraggedTaskId(null);
      setDropTargetStatus(null);
    }
  }

  function handleTaskKeyDown(event, task) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    const currentStatus = task.apiStatus
      || API_TASK_STATUS_OPTIONS.find((option) => option.label === task.status)?.value;
    const currentIndex = columns.findIndex((column) => column.id === currentStatus);
    const targetIndex = currentIndex + (event.key === 'ArrowRight' ? 1 : -1);
    const target = columns[targetIndex];
    if (!target || !(ALLOWED_STATUS_TRANSITIONS[currentStatus] || []).includes(target.id)) return;

    event.preventDefault();
    void moveTask(task.id, target.id);
  }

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
          <p className="project-description">Track tasks as they move through your team workflow.</p>
        </div>
        <div className="project-heading-actions">
          <button
            type="button"
            className="primary"
            onClick={() => setShowCreateForm((open) => !open)}
            disabled={isArchived}
          >
            {showCreateForm ? 'Cancel' : '+ New task'}
          </button>
          <Link className="secondary" to={`/projects/${project.id}/import`}>Import CSV</Link>
          <Link className="secondary" to={`/projects/${project.id}`}>← Project overview</Link>
        </div>
      </section>

      <FilterControls key={project.id + location.search} scope="TASK" filters={filters} invalid={invalid} onApply={applyFilters} />
      {valid && boardTasks.length > 0 && visibleTasks.length === 0 && <p role="status">No tasks match the current filters.</p>}
      {isArchived && <p className="board-notice" role="status">This project is archived. Task changes are disabled.</p>}
      {moveError && <p className="form-error board-move-error" role="alert">{moveError}</p>}

      {showCreateForm && (
        <form className="panel create-task-form" onSubmit={handleCreateTask}>
          <h2>Add task to {project.name}</h2>
          {createError && <p className="form-error" role="alert">{createError}</p>}
          <div className="create-task-grid">
            <label>
              Title
              <input
                required
                maxLength={200}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="What needs to get done?"
              />
            </label>
            <label>
              Priority
              <select value={priority} onChange={(event) => setPriority(event.target.value)}>
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
                <option value="URGENT">Urgent</option>
              </select>
            </label>
            <label>
              Due date
              <input
                type="date"
                value={dueDate}
                onChange={(event) => setDueDate(event.target.value)}
              />
            </label>
            <label className="create-task-description">
              Description
              <textarea
                rows={2}
                maxLength={2000}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Optional context or acceptance criteria"
              />
            </label>
          </div>
          <button type="submit" className="primary" disabled={creating}>
            {creating ? 'Creating…' : 'Create task'}
          </button>
        </form>
      )}

      {boardTasks.length === 0 && (
        <p className="empty-state board-no-tasks" role="status">No tasks have been added to this project yet.</p>
      )}
      <div className="board-columns">
        {columns.map((column) => (
          <section
            className={`board-column${dropTargetStatus === column.id ? ' is-drop-target' : ''}`}
            key={column.id}
            aria-labelledby={`column-${column.id}`}
            onDragOver={(event) => {
              if (!isArchived && draggedTaskId) event.preventDefault();
            }}
            onDragEnter={() => setDropTargetStatus(column.id)}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) setDropTargetStatus(null);
            }}
            onDrop={(event) => {
              event.preventDefault();
              if (draggedTaskId) void moveTask(draggedTaskId, column.id);
            }}
          >
            <div className="board-column-heading">
              <h2 id={`column-${column.id}`}>{column.label}</h2>
              <span>{column.tasks.length}</span>
            </div>
            {column.tasks.length === 0 ? (
              <p className="empty-state board-empty">Drop a task here or use its move controls.</p>
            ) : (
              <ul className="board-task-list">
                {column.tasks.map((task) => {
                  const overdue = isTaskOverdue(task);
                  const currentStatus = task.apiStatus
                    || API_TASK_STATUS_OPTIONS.find((option) => option.label === task.status)?.value;
                  const allowedNext = ALLOWED_STATUS_TRANSITIONS[currentStatus] || [];
                  return (
                    <li
                      className={`board-task-card${movingTaskId === task.id ? ' is-moving' : ''}`}
                      key={task.id}
                      draggable={!isArchived && !movingTaskId}
                      onDragStart={(event) => {
                        event.dataTransfer.effectAllowed = 'move';
                        setDraggedTaskId(task.id);
                        setMoveError('');
                      }}
                      onDragEnd={() => {
                        setDraggedTaskId(null);
                        setDropTargetStatus(null);
                      }}
                    >
                      <button
                        type="button"
                        className="board-task-trigger"
                        aria-label={`Open task ${task.title}`}
                        aria-keyshortcuts="ArrowLeft ArrowRight"
                        onClick={() => setSelectedTaskId(task.id)}
                        onKeyDown={(event) => handleTaskKeyDown(event, task)}
                      >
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
                      </button>
                      {allowedNext.length > 0 && (
                        <div className="board-task-move-actions" aria-label={`Move ${task.title}`}>
                          {allowedNext.map((status) => {
                            const target = API_TASK_STATUS_OPTIONS.find((option) => option.value === status);
                            if (!target) return null;
                            return (
                              <button
                                key={status}
                                type="button"
                                className="board-move-button"
                                onClick={() => void moveTask(task.id, status)}
                                disabled={Boolean(movingTaskId) || isArchived}
                              >
                                Move to {target.label}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        ))}
      </div>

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
