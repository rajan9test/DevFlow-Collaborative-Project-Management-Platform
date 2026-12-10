import { useState } from 'react';
import { hexToRgba, LABEL_COLOR_PRESETS } from '../labelColors';

/**
 * Multi-select label picker with inline custom label creation.
 */
export function LabelPicker({ labels, selectedIds, onChange, onCreateLabel }) {
  const [showNew, setShowNew] = useState(false);
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState(LABEL_COLOR_PRESETS[0]);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');

  const selectedSet = new Set(selectedIds);

  function toggleLabel(labelId) {
    if (selectedSet.has(labelId)) {
      onChange(selectedIds.filter((id) => id !== labelId));
    } else {
      onChange([...selectedIds, labelId]);
    }
  }

  async function handleCreate(event) {
    event.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) {
      setError('Enter a label name');
      return;
    }
    setCreating(true);
    setError('');
    try {
      const created = await onCreateLabel({ name: trimmed, color: newColor });
      onChange([...selectedIds, created.id]);
      setNewName('');
      setShowNew(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="label-picker">
      <div className="label-picker__header">
        <span className="field-label">Labels ({selectedIds.length} selected)</span>
        <button
          type="button"
          className="text-link-btn"
          onClick={() => {
            setShowNew((prev) => !prev);
            setError('');
          }}
        >
          {showNew ? 'Cancel' : '+ Create label'}
        </button>
      </div>

      <div className="label-picker__options" role="group" aria-label="Task labels">
        {labels.map((label) => {
          const active = selectedSet.has(label.id);
          const color = label.color || '#7397ff';
          return (
            <button
              key={label.id}
              type="button"
              className={`label-option ${active ? 'is-selected' : ''}`}
              onClick={() => toggleLabel(label.id)}
              aria-pressed={active}
              style={
                active
                  ? {
                      color,
                      borderColor: color,
                      backgroundColor: hexToRgba(color, 0.2)
                    }
                  : undefined
              }
            >
              <span className="label-badge__dot" style={{ backgroundColor: color }} aria-hidden="true" />
              <span>{label.name}</span>
              {active ? <span className="label-option__check" aria-hidden="true">✓</span> : null}
            </button>
          );
        })}
      </div>

      {showNew ? (
        <div className="inline-label-creator">
          <div className="inline-label-creator__row">
            <input
              type="text"
              className="input"
              placeholder="e.g. Performance, API, Auth"
              value={newName}
              maxLength={32}
              onChange={(e) => setNewName(e.target.value)}
            />
            <button
              type="button"
              className="btn-primary btn-sm"
              disabled={creating}
              onClick={handleCreate}
            >
              {creating ? 'Adding...' : 'Add'}
            </button>
          </div>
          <div className="color-swatches" role="radiogroup" aria-label="Label color">
            {LABEL_COLOR_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                className={`color-swatch ${newColor === preset ? 'is-active' : ''}`}
                style={{ backgroundColor: preset }}
                onClick={() => setNewColor(preset)}
                aria-label={`Select color ${preset}`}
                aria-checked={newColor === preset}
                role="radio"
              />
            ))}
          </div>
          {error ? <p className="form-error">{error}</p> : null}
        </div>
      ) : null}
    </div>
  );
}
