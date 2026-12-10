import { useState } from 'react';
import { LABEL_COLOR_PRESETS } from '../labelColors';
import { LabelBadge } from './LabelBadge';

/**
 * Modal for creating, renaming, recoloring, and deleting project labels.
 */
export function LabelManagerModal({ isOpen, labels, onClose, onCreate, onUpdate, onDelete }) {
  const [name, setName] = useState('');
  const [color, setColor] = useState(LABEL_COLOR_PRESETS[0]);
  const [editingId, setEditingId] = useState(null);
  const [editName, setEditName] = useState('');
  const [editColor, setEditColor] = useState(LABEL_COLOR_PRESETS[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  async function handleCreate(event) {
    event.preventDefault();
    if (!name.trim()) {
      setError('Label name is required');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onCreate({ name: name.trim(), color });
      setName('');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function startEdit(label) {
    setEditingId(label.id);
    setEditName(label.name);
    setEditColor(label.color);
    setError('');
  }

  async function saveEdit(id) {
    if (!editName.trim()) {
      setError('Label name cannot be empty');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onUpdate(id, { name: editName.trim(), color: editColor });
      setEditingId(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(id) {
    setBusy(true);
    setError('');
    try {
      await onDelete(id);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="label-manager-title">
      <div className="modal-card modal-card--narrow">
        <div className="modal-card__header">
          <h2 id="label-manager-title">Manage Labels</h2>
          <button type="button" className="btn-ghost btn-sm" onClick={onClose} aria-label="Close modal">
            ✕
          </button>
        </div>

        <form className="label-create-form" onSubmit={handleCreate}>
          <div className="inline-label-creator__row">
            <input
              type="text"
              className="input"
              placeholder="New label name..."
              value={name}
              maxLength={32}
              onChange={(e) => setName(e.target.value)}
            />
            <button type="submit" className="btn-primary btn-sm" disabled={busy}>
              Add Label
            </button>
          </div>
          <div className="color-swatches">
            {LABEL_COLOR_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                className={`color-swatch ${color === preset ? 'is-active' : ''}`}
                style={{ backgroundColor: preset }}
                onClick={() => setColor(preset)}
                aria-label={`Color ${preset}`}
              />
            ))}
          </div>
        </form>

        {error ? <p className="form-error">{error}</p> : null}

        <ul className="label-manager-list">
          {labels.map((label) => (
            <li key={label.id} className="label-manager-item">
              {editingId === label.id ? (
                <div className="label-manager-edit">
                  <input
                    type="text"
                    className="input"
                    value={editName}
                    maxLength={32}
                    onChange={(e) => setEditName(e.target.value)}
                  />
                  <div className="color-swatches">
                    {LABEL_COLOR_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        className={`color-swatch ${editColor === preset ? 'is-active' : ''}`}
                        style={{ backgroundColor: preset }}
                        onClick={() => setEditColor(preset)}
                        aria-label={`Edit color ${preset}`}
                      />
                    ))}
                  </div>
                  <div className="label-manager-item__actions">
                    <button
                      type="button"
                      className="btn-primary btn-sm"
                      disabled={busy}
                      onClick={() => saveEdit(label.id)}
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      className="btn-ghost btn-sm"
                      onClick={() => setEditingId(null)}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="label-manager-item__info">
                    <LabelBadge label={label} size="md" />
                    <span className="label-manager-item__count">
                      {label.taskCount ?? 0} {label.taskCount === 1 ? 'task' : 'tasks'}
                    </span>
                  </div>
                  <div className="label-manager-item__actions">
                    <button
                      type="button"
                      className="btn-ghost btn-sm"
                      onClick={() => startEdit(label)}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="btn-ghost btn-sm btn-danger-text"
                      disabled={busy}
                      onClick={() => handleDelete(label.id)}
                    >
                      Delete
                    </button>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
