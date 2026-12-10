import { WIDGETS } from './dashboardLayout.js';

export default function WidgetCatalog({ widgetIds, disabled, onAdd }) {
  return (
    <section className="dashboard-catalog" aria-labelledby="widget-catalog-title">
      <div className="dashboard-section-heading">
        <div>
          <h2 id="widget-catalog-title">Widget catalog</h2>
          <p>Add a widget to your dashboard.</p>
        </div>
      </div>
      <ul className="dashboard-catalog-list">
        {WIDGETS.map((widget) => {
          const isAdded = widgetIds.includes(widget.id);
          return (
            <li className="dashboard-catalog-item" key={widget.id}>
              <div>
                <h3>{widget.title}</h3>
                <p>{widget.description}</p>
              </div>
              <button
                className="dashboard-button dashboard-button-secondary"
                type="button"
                onClick={() => onAdd(widget.id)}
                disabled={disabled || isAdded}
                aria-label={isAdded ? `${widget.title} is already added` : `Add ${widget.title}`}
              >
                {isAdded ? 'Added' : 'Add'}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
