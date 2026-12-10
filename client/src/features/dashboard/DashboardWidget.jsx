export default function DashboardWidget({
  widget,
  position,
  total,
  disabled,
  onMove,
  onRemove
}) {
  return (
    <article className="dashboard-widget" aria-labelledby={`widget-title-${widget.id}`}>
      <header className="dashboard-widget-header">
        <div>
          <p className="dashboard-widget-position">Widget {position} of {total}</p>
          <h3 id={`widget-title-${widget.id}`}>{widget.title}</h3>
        </div>
        <div className="dashboard-widget-actions" role="group" aria-label={`${widget.title} controls`}>
          <button
            className="dashboard-icon-button"
            type="button"
            onClick={() => onMove(widget.id, 'up')}
            disabled={disabled || position === 1}
            aria-label={`Move ${widget.title} up`}
            title="Move up"
          >↑</button>
          <button
            className="dashboard-icon-button"
            type="button"
            onClick={() => onMove(widget.id, 'down')}
            disabled={disabled || position === total}
            aria-label={`Move ${widget.title} down`}
            title="Move down"
          >↓</button>
          <button
            className="dashboard-button dashboard-button-quiet"
            type="button"
            onClick={() => onRemove(widget.id)}
            disabled={disabled}
            aria-label={`Remove ${widget.title}`}
          >Remove</button>
        </div>
      </header>
      <div className="dashboard-widget-body">
        <p className="dashboard-integration-note">
          Data integration not connected. This widget will show {widget.description.replace(/^A future /, '').replace(/\.$/, '')}.
        </p>
      </div>
    </article>
  );
}
