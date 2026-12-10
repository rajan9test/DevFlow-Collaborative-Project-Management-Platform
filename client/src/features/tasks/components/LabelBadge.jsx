import { hexToRgba } from '../labelColors';

/**
 * Renders a small, visually distinct colored tag for a task label.
 */
export function LabelBadge({ label, onRemove, size = 'sm' }) {
  const color = label.color || '#7397ff';
  return (
    <span
      className={`label-badge label-badge--${size}`}
      style={{
        color,
        backgroundColor: hexToRgba(color, 0.14),
        borderColor: hexToRgba(color, 0.38)
      }}
    >
      <span className="label-badge__dot" style={{ backgroundColor: color }} aria-hidden="true" />
      <span className="label-badge__text">{label.name}</span>
      {onRemove ? (
        <button
          type="button"
          className="label-badge__remove"
          onClick={(event) => {
            event.stopPropagation();
            onRemove(label);
          }}
          aria-label={`Remove label ${label.name}`}
          title={`Remove ${label.name}`}
        >
          ×
        </button>
      ) : null}
    </span>
  );
}
