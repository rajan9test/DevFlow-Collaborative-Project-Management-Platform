import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { LabelManagerModal } from './components/LabelManagerModal';
import { TaskCard } from './components/TaskCard';
import { TaskModal } from './components/TaskModal';
import { hexToRgba } from './labelColors';
import {
  createLabel,
  createTask,
  deleteLabel,
  deleteTask,
  fetchLabels,
  fetchTasks,
  removeTaskLabel,
  updateLabel,
  updateTask
} from './tasksApi';

const STATUS_FILTERS = [
  { value: '', label: 'All Statuses' },
  { value: 'TODO', label: 'To Do' },
  { value: 'IN_PROGRESS', label: 'In Progress' },
  { value: 'IN_REVIEW', label: 'In Review' },
  { value: 'DONE', label: 'Done' }
];

export function TasksPage() {
  const [project, setProject] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [labels, setLabels] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [labelFilter, setLabelFilter] = useState('');

  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState(null);
  const [labelManagerOpen, setLabelManagerOpen] = useState(false);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [taskData, labelData] = await Promise.all([
        fetchTasks({
          status: statusFilter,
          labelId: labelFilter,
          search: search.trim()
        }),
        fetchLabels()
      ]);
      setProject(taskData.project || labelData.project);
      setTasks(taskData.tasks || []);
      setLabels(labelData.labels || []);
    } catch (err) {
      setError(err.message || 'Unable to load workspace tasks');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, labelFilter, search]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  async function handleSaveTask(payload, taskId) {
    if (taskId) {
      await updateTask(taskId, payload);
    } else {
      await createTask(payload);
    }
    await loadWorkspace();
  }

  async function handleDeleteTask(taskId) {
    await deleteTask(taskId);
    await loadWorkspace();
  }

  async function handleStatusChange(taskId, status) {
    await updateTask(taskId, { status });
    await loadWorkspace();
  }

  async function handleRemoveTaskLabel(taskId, labelId) {
    await removeTaskLabel(taskId, labelId);
    await loadWorkspace();
  }

  async function handleCreateLabel(payload) {
    const data = await createLabel({ ...payload, projectId: project?.id });
    await loadWorkspace();
    return data.label;
  }

  async function handleUpdateLabel(id, payload) {
    await updateLabel(id, payload);
    await loadWorkspace();
  }

  async function handleDeleteLabel(id) {
    await deleteLabel(id);
    if (labelFilter === id) {
      setLabelFilter('');
    }
    await loadWorkspace();
  }

  function openCreateModal() {
    setEditingTask(null);
    setTaskModalOpen(true);
  }

  function openEditModal(task) {
    setEditingTask(task);
    setTaskModalOpen(true);
  }

  return (
    <main className="shell">
      <nav className="nav">
        <Link className="brand" to="/">
          ◈ DevFlow
        </Link>
        <div className="nav-links">
          <Link className="nav-link" to="/">
            Overview
          </Link>
          <Link className="nav-link is-active" to="/tasks">
            Task Board
          </Link>
        </div>
      </nav>

      <header className="board-header">
        <div>
          <p className="eyebrow">{project ? project.name.toUpperCase() : 'WORKSPACE'}</p>
          <h1 className="board-title">Tasks &amp; Labels</h1>
          <p className="board-subtitle">
            Organize work with color-coded labels across frontend, backend, UI/UX, bug fixes, testing, and docs.
          </p>
        </div>
        <div className="board-header__actions">
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setLabelManagerOpen(true)}
          >
            Manage Labels ({labels.length})
          </button>
          <button type="button" className="btn-primary" onClick={openCreateModal}>
            + New Task
          </button>
        </div>
      </header>

      <section className="toolbar" aria-label="Filter tasks">
        <div className="toolbar__inputs">
          <input
            type="search"
            className="input toolbar__search"
            placeholder="Search tasks by title or description..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            className="input toolbar__select"
            value={statusFilter}
            aria-label="Filter by status"
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            {STATUS_FILTERS.map((opt) => (
              <option key={opt.value || 'all'} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="label-filter-bar" role="group" aria-label="Filter by label">
          <button
            type="button"
            className={`filter-chip ${labelFilter === '' ? 'is-active' : ''}`}
            onClick={() => setLabelFilter('')}
          >
            All Labels
          </button>
          {labels.map((label) => {
            const active = labelFilter === label.id;
            return (
              <button
                key={label.id}
                type="button"
                className={`filter-chip ${active ? 'is-active' : ''}`}
                onClick={() => setLabelFilter(active ? '' : label.id)}
                style={
                  active
                    ? {
                        color: label.color,
                        borderColor: label.color,
                        backgroundColor: hexToRgba(label.color, 0.18)
                      }
                    : undefined
                }
              >
                <span
                  className="label-badge__dot"
                  style={{ backgroundColor: label.color }}
                  aria-hidden="true"
                />
                <span>{label.name}</span>
                <span className="filter-chip__count">{label.taskCount ?? 0}</span>
              </button>
            );
          })}
        </div>
      </section>

      {error ? (
        <div className="error-banner" role="alert">
          <span>{error}</span>
          <button type="button" className="btn-ghost btn-sm" onClick={loadWorkspace}>
            Retry
          </button>
        </div>
      ) : null}

      {loading ? (
        <div className="empty-state">Loading tasks...</div>
      ) : tasks.length === 0 ? (
        <div className="empty-state">
          <p>No tasks match the current filters.</p>
          <button type="button" className="btn-primary" onClick={openCreateModal}>
            Create your first task
          </button>
        </div>
      ) : (
        <section className="task-grid" aria-label="Tasks">
          {tasks.map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              onEdit={openEditModal}
              onDelete={handleDeleteTask}
              onStatusChange={handleStatusChange}
              onRemoveLabel={handleRemoveTaskLabel}
            />
          ))}
        </section>
      )}

      <TaskModal
        isOpen={taskModalOpen}
        task={editingTask}
        labels={labels}
        onClose={() => setTaskModalOpen(false)}
        onSave={handleSaveTask}
        onCreateLabel={handleCreateLabel}
      />

      <LabelManagerModal
        isOpen={labelManagerOpen}
        labels={labels}
        onClose={() => setLabelManagerOpen(false)}
        onCreate={handleCreateLabel}
        onUpdate={handleUpdateLabel}
        onDelete={handleDeleteLabel}
      />

      <footer>DevFlow · Collaborative Project Management Platform</footer>
    </main>
  );
}
