import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import DashboardWidget from './DashboardWidget.jsx';
import WidgetCatalog from './WidgetCatalog.jsx';
import {
  addWidget,
  getDefaultWidgetIds,
  moveWidget,
  removeWidget,
  validateWidgetIds,
  WIDGETS
} from './dashboardLayout.js';
import { loadLayout, resetLayout, saveLayout } from './dashboardLayoutStore.js';
import './DashboardPage.css';

const widgetById = new Map(WIDGETS.map((widget) => [widget.id, widget]));

export default function DashboardPage() {
  const [widgetIds, setWidgetIds] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [layoutWarning, setLayoutWarning] = useState('');
  const [saveError, setSaveError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const loadDashboard = useCallback(async () => {
    setLoadError('');
    setLayoutWarning('');
    setWidgetIds(null);
    try {
      const savedLayout = await loadLayout();
      const validation = validateWidgetIds(savedLayout);
      if (!validation.valid) {
        setWidgetIds(getDefaultWidgetIds());
        setLayoutWarning(`The saved layout was invalid. Showing the default layout. ${validation.errors.join(' ')}`);
        return;
      }
      setWidgetIds(validation.widgetIds);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'The dashboard could not be loaded.');
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const widgets = useMemo(
    () => (widgetIds ?? []).map((id) => widgetById.get(id)).filter(Boolean),
    [widgetIds]
  );
  const controlsDisabled = widgetIds === null || isSaving;

  const saveNextLayout = async (nextWidgetIds, successMessage) => {
    setSaveError('');
    setStatusMessage('');
    setIsSaving(true);
    try {
      const saved = await saveLayout(nextWidgetIds);
      setWidgetIds(saved);
      setLayoutWarning('');
      setStatusMessage(successMessage);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'The dashboard layout could not be saved.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleAdd = (widgetId) => {
    if (widgetIds === null) return;
    try {
      void saveNextLayout(addWidget(widgetIds, widgetId), 'Widget added.');
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'The widget could not be added.');
    }
  };

  const handleRemove = (widgetId) => {
    if (widgetIds === null) return;
    void saveNextLayout(removeWidget(widgetIds, widgetId), 'Widget removed.');
  };

  const handleMove = (widgetId, direction) => {
    if (widgetIds === null) return;
    void saveNextLayout(moveWidget(widgetIds, widgetId, direction), 'Widget order updated.');
  };

  const handleReset = async () => {
    setSaveError('');
    setStatusMessage('');
    setIsSaving(true);
    try {
      const defaults = await resetLayout();
      setWidgetIds(defaults);
      setLayoutWarning('');
      setStatusMessage('Default dashboard layout restored.');
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'The default layout could not be restored.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <main className="dashboard-page">
      <nav className="dashboard-nav" aria-label="Primary navigation">
        <Link className="dashboard-brand" to="/">DevFlow</Link>
        <Link className="dashboard-home-link" to="/">Back to home</Link>
      </nav>

      <header className="dashboard-page-heading">
        <div>
          <p className="dashboard-eyebrow">YOUR WORKSPACE</p>
          <h1>Customize your dashboard</h1>
          <p>Choose the widgets you want to see and arrange them in your preferred order.</p>
        </div>
        <button
          className="dashboard-button dashboard-button-secondary"
          type="button"
          onClick={handleReset}
          disabled={controlsDisabled}
        >Restore default layout</button>
      </header>

      {widgetIds === null && !loadError && (
        <p className="dashboard-message" role="status">Loading dashboard layout…</p>
      )}
      {loadError && (
        <div className="dashboard-alert" role="alert">
          <p>Dashboard layout could not be loaded: {loadError}</p>
          <button className="dashboard-button dashboard-button-secondary" type="button" onClick={loadDashboard}>
            Try again
          </button>
        </div>
      )}
      {layoutWarning && <p className="dashboard-alert" role="alert">{layoutWarning}</p>}
      {saveError && <p className="dashboard-alert" role="alert">Dashboard update failed: {saveError}</p>}
      {statusMessage && <p className="dashboard-message" role="status" aria-live="polite">{statusMessage}</p>}

      {widgetIds !== null && (
        <div className="dashboard-content">
          <section className="dashboard-layout" aria-labelledby="dashboard-widgets-title">
            <div className="dashboard-section-heading">
              <div>
                <h2 id="dashboard-widgets-title">Your widgets</h2>
                <p>Use the move controls to change their order.</p>
              </div>
              {isSaving && <span className="dashboard-saving" role="status">Updating layout…</span>}
            </div>

            {widgets.length === 0 ? (
              <div className="dashboard-empty-state">
                <h3>Your dashboard is empty</h3>
                <p>Add a widget from the catalog below, or restore the default layout.</p>
              </div>
            ) : (
              <ol className="dashboard-widget-list" aria-label="Dashboard widgets in display order">
                {widgets.map((widget, index) => (
                  <li key={widget.id}>
                    <DashboardWidget
                      widget={widget}
                      position={index + 1}
                      total={widgets.length}
                      disabled={isSaving}
                      onMove={handleMove}
                      onRemove={handleRemove}
                    />
                  </li>
                ))}
              </ol>
            )}
          </section>

          <WidgetCatalog widgetIds={widgetIds} disabled={isSaving} onAdd={handleAdd} />
        </div>
      )}

      <p className="dashboard-temporary-note">
        Layout changes are held in memory for this page session only. Data integration is not connected.
      </p>
    </main>
  );
}
