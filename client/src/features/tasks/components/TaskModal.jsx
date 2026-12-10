import { useEffect, useState } from 'react';
import { LabelPicker } from './LabelPicker';

/**
 * Modal form for creating a new task or editing an existing task and its labels.
 */
export function TaskModal({ isOpen, task, labels, onClose, onSave, onCreateLabel }) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState('TODO');
  const [priority, setPriority] = useState('MEDIUM');
  const [dueDate, setDueDate] = useState('');
  const [selectedLabelIds, setSelectedLabelIds] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    if (task) {
      setTitle(task.title || '');
      setDescription(task.description || '');
      setStatus(task.status || 'TODO');
      setPriority(task.priority || 'MEDIUM');
      setDueDate(task.dueDate ? task.dueDate.slice(0, 10) : '');
      setSelectedLabelIds((task.labels || []).map((l) => l.id));
    } else {
      setTitle('');
      setDescription('');
      setStatus('TODO');
      setPriority('MEDIUM');
      setDueDate('');
      setSelectedLabelIds([]);
    }
    setError('');
  }, [isOpen, task]);

  if (!isOpen) return null;

  async function handleSubmit(event) {
    event.preventDefault();
    if (!title.trim()) {
      setError('Task title is required');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onSave(
        {
          title: title.trim(),
          description: description.trim() ? description.trim() : null,
          status,
          priority,
          dueDate: dueDate || null,
          labelIds: selectedLabelIds
        },
        task?.id
      );
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="task-modal-title">
      <div className="modal-card">
        <div className="modal-card__header">
          <h2 id="task-modal-title">{task ? 'Edit Task' : 'Create New Task'}</h2>
          <button type="button" className="btn-ghost btn-sm" onClick={onClose} aria-label="Close modal">
            ✕
          </button>
        </div>

        <form className="modal-form" onSubmit={handleSubmit}>
          <label className="field">
            <span className="field-label">Title *</span>
            <input
              type="text"
              className="input"
              placeholder="e.g. Build label filter chips"
              value={title}
              maxLength={140}
              onChange={(e) => setTitle(e.target.value)}
              autoFocus
            />
          </label>

          <label className="field">
            <span className="field-label">Description</span>
            <textarea
              className="input textarea"
              rows={3}
              placeholder="Add context or acceptance criteria..."
              value={description}
              maxLength={2000}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>

          <div className="field-row">
            <label className="field">
              <span className="field-label">Status</span>
              <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="TODO">To Do</option>
                <option value="IN_PROGRESS">In Progress</option>
                <option value="IN_REVIEW">In Review</option>
                <option value="DONE">Done</option>
              </select>
            </label>

            <label className="field">
              <span className="field-label">Priority</span>
              <select className="input" value={priority} onChange={(e) => setPriority(e.target.value)}>
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
                <option value="URGENT">Urgent</option>
              </select>
            </label>

            <label className="field">
              <span className="field-label">Due Date</span>
              <input
                type="date"
                className="input"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </label>
          </div>

          <LabelPicker
            labels={labels}
            selectedIds={selectedLabelIds}
            onChange={setSelectedLabelIds}
            onCreateLabel={onCreateLabel}
          />

          {error ? <p className="form-error">{error}</p> : null}

          <div className="modal-card__footer">
            <button type="button" className="btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={saving}>
              {saving ? 'Saving...' : task ? 'Save Changes' : 'Create Task'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
