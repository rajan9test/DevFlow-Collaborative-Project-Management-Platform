import { useEffect, useMemo, useState } from 'react';
import { getProjectTasks, updateTaskStatus } from './api/tasks.js';

const columns = [
  { id: 'TODO', label: 'To do', hint: 'Ready to start' },
  { id: 'IN_PROGRESS', label: 'In progress', hint: 'Work underway' },
  { id: 'DONE', label: 'Done', hint: 'Shipped work' }
];

export default function Board({ projectId }) {
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(Boolean(projectId));
  const [error, setError] = useState('');
  const [draggedId, setDraggedId] = useState(null);
  const [movingId, setMovingId] = useState(null);

  useEffect(() => {
    if (!projectId) return;
    let active = true;
    setLoading(true);
    getProjectTasks(projectId).then((data) => {
      if (active) setTasks(data.items);
    }).catch((requestError) => {
      if (active) setError(requestError.message);
    }).finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [projectId]);

  const moveTask = async (taskId, nextStatus) => {
    const current = tasks.find((task) => task.id === taskId);
    if (!current || current.status === nextStatus || movingId) return;
    setError('');
    setMovingId(taskId);
    setTasks((currentTasks) => currentTasks.map((task) => task.id === taskId ? { ...task, status: nextStatus } : task));
    try {
      const saved = await updateTaskStatus(taskId, nextStatus);
      setTasks((currentTasks) => currentTasks.map((task) => task.id === taskId ? saved : task));
    } catch (requestError) {
      setTasks((currentTasks) => currentTasks.map((task) => task.id === taskId ? current : task));
      setError(`Could not move “${current.title}”. ${requestError.message}`);
    } finally { setMovingId(null); }
  };

  const grouped = useMemo(() => Object.fromEntries(columns.map((column) => [column.id, tasks.filter((task) => task.status === column.id)])), [tasks]);
  if (!projectId) return <EmptyBoard message="Add a projectId query parameter to open a project board." />;
  if (loading) return <p className="board-state">Loading board…</p>;
  if (error && tasks.length === 0) return <EmptyBoard message={error} />;

  return <section className="board" aria-label="Kanban board">
    <div className="board-heading"><div><p className="eyebrow">PROJECT BOARD</p><h1>Move work forward.</h1></div><p className="board-help">Drag a task to another column, or focus it and use ← / →.</p></div>
    {error && <p className="board-error" role="alert">{error}</p>}
    <div className="board-columns">
      {columns.map((column) => <section className="board-column" key={column.id} onDragOver={(event) => event.preventDefault()} onDrop={() => draggedId && moveTask(draggedId, column.id)} aria-labelledby={`${column.id}-heading`}>
        <header><div><h2 id={`${column.id}-heading`}>{column.label}</h2><p>{column.hint}</p></div><span>{grouped[column.id].length}</span></header>
        <div className="task-list">
          {grouped[column.id].map((task) => <article className={`task-card ${movingId === task.id ? 'is-moving' : ''}`} key={task.id} draggable={!movingId} onDragStart={() => setDraggedId(task.id)} onDragEnd={() => setDraggedId(null)} tabIndex="0" aria-label={`${task.title}, ${column.label}`} onKeyDown={(event) => {
            const index = columns.findIndex((item) => item.id === task.status);
            if (event.key === 'ArrowLeft' && index > 0) { event.preventDefault(); moveTask(task.id, columns[index - 1].id); }
            if (event.key === 'ArrowRight' && index < columns.length - 1) { event.preventDefault(); moveTask(task.id, columns[index + 1].id); }
          }}>
            <div className="task-topline"><span className={`priority priority-${task.priority?.toLowerCase()}`}>{task.priority || 'MEDIUM'}</span><span className="drag-label">↕ Move</span></div>
            <h3>{task.title}</h3>
            {task.description && <p>{task.description}</p>}
            <div className="task-actions" aria-label={`Move ${task.title}`}>
              {columns.filter((item) => item.id !== task.status).map((target) => <button key={target.id} type="button" onClick={() => moveTask(task.id, target.id)} disabled={Boolean(movingId)}>{target.label}</button>)}
            </div>
          </article>)}
          {grouped[column.id].length === 0 && <p className="drop-hint">Drop tasks here</p>}
        </div>
      </section>)}
    </div>
  </section>;
}

function EmptyBoard({ message }) { return <section className="board-state"><h1>Kanban board</h1><p>{message}</p></section>; }
