import { useId, useState } from 'react';
import { sameFilters, validateFilters } from './filters.js';
import { useSavedViews } from './useSavedViews.js';
import './savedViews.css';

function ViewForm({ mode, view, busy, onCancel, onSubmit }) {
  const [name, setName] = useState(view?.name ?? '');
  const [visibility, setVisibility] = useState('PRIVATE');
  const id = useId();
  return (
    <form className="sv-form" onSubmit={event => {
      event.preventDefault();
      if (name.trim() && name.trim().length <= 100) onSubmit({ name: name.trim(), ...(mode === 'create' ? { visibility } : {}) });
    }}>
      <h3>{mode === 'create' ? 'Create saved view' : 'Rename saved view'}</h3>
      <label htmlFor={id}>View name</label>
      <input id={id} autoFocus value={name} maxLength={100} required onChange={event => setName(event.target.value)} disabled={busy} />
      {mode === 'create' && <label>Visibility
        <select value={visibility} onChange={event => setVisibility(event.target.value)} disabled={busy}>
          <option value="PRIVATE">Private — only me</option>
          <option value="SHARED">Shared — authorized organization members</option>
        </select>
      </label>}
      <div className="sv-actions">
        <button type="submit" disabled={busy || !name.trim()}>{busy ? 'Saving…' : 'Save'}</button>
        <button type="button" onClick={onCancel} disabled={busy}>Cancel</button>
      </div>
    </form>
  );
}

// The host page supplies the same URL-derived filters that drive its data query.
export default function SavedViewsPanel({ scope, filters, onApply, api, onSessionExpired }) {
  const store = useSavedViews(api, onSessionExpired);
  const [action, setAction] = useState(null);
  const [notice, setNotice] = useState('');
  const [localError, setLocalError] = useState('');
  const titleId = useId();
  const validCurrent = validateFilters(scope, filters).valid;
  const disabled = !api || store.loading || store.busy || Boolean(action);
  function begin(mode, view = null) {
    setNotice(''); setLocalError(''); setAction({ mode, view });
  }
  function apply(view) {
    const result = validateFilters(scope, view.filters);
    setNotice(''); setLocalError('');
    if (!result.valid) {
      setLocalError('Cannot apply this view: unsupported or invalid filters (' + result.invalid.join(', ') + '). Current filters were kept.');
      return;
    }
    onApply(result.filters);
    setNotice('Applied ' + view.name + '.');
  }
  async function submit(input = {}) {
    if (!action) return;
    const { mode, view } = action;
    if ((mode === 'create' || mode === 'update') && !validCurrent) {
      setLocalError('Correct the current filters before saving.'); return;
    }
    setLocalError(''); setNotice('');
    const ok = mode === 'create' ? await store.create({ ...input, filters: { ...filters } })
      : mode === 'rename' ? await store.update(view.id, { name: input.name })
      : mode === 'update' ? await store.update(view.id, { filters: { ...filters } })
      : await store.remove(view.id);
    if (ok) { setAction(null); setNotice(mode === 'delete' ? 'View deleted.' : 'View saved.'); }
  }
  return (
    <section className="sv-panel" aria-labelledby={titleId} aria-busy={store.loading || store.busy}>
      <header className="sv-heading">
        <h2 id={titleId}>Saved views</h2>
        <button type="button" onClick={() => begin('create')} disabled={disabled || !validCurrent}>Save current filters</button>
      </header>
      {!api && <p role="status">Saved-view persistence is unavailable until backend issue #148 is integrated. This is a non-production prototype.</p>}
      {store.loading && <p role="status">Loading saved views…</p>}
      {(store.error || localError) && <p role="alert" className="sv-error">{localError || store.error}</p>}
      {store.error && <button type="button" onClick={() => { setAction(null); store.reload(); }} disabled={store.busy || store.loading}>Reload saved views</button>}
      {notice && <p role="status">{notice}</p>}
      {action && (action.mode === 'create' || action.mode === 'rename') &&
        <ViewForm key={action.mode + (action.view?.id ?? '')} mode={action.mode} view={action.view} busy={store.busy} onCancel={() => setAction(null)} onSubmit={submit} />}
      {action && (action.mode === 'delete' || action.mode === 'update') &&
        <form className="sv-form" onSubmit={event => { event.preventDefault(); submit(); }}>
          <p>{action.mode === 'delete' ? 'Delete ' + action.view.name + '? Tasks and projects will not be deleted.' : 'Replace the filters in ' + action.view.name + ' with current filters?'}</p>
          <div className="sv-actions">
            <button type="button" autoFocus disabled={store.busy} onClick={() => setAction(null)}>Cancel</button>
            <button type="submit" disabled={store.busy || (action.mode === 'update' && !validCurrent)}>{action.mode === 'delete' ? 'Confirm delete' : 'Confirm update'}</button>
          </div>
        </form>}
      {api && !store.loading && !store.error && !store.views.length && <p>No saved views yet. Save your current filters to get started.</p>}
      <ul className="sv-list">
        {store.views.map(view => {
          const valid = validateFilters(scope, view.filters).valid;
          const selected = valid && validCurrent && sameFilters(view.filters, filters);
          return (
            <li key={view.id} className="sv-item">
              <div className="sv-item-main">
                <button type="button" className="sv-apply" aria-pressed={selected} disabled={store.busy || Boolean(action)} onClick={() => apply(view)}>{view.name}</button>
                <span className={'sv-visibility sv-' + view.visibility.toLowerCase()}><span aria-hidden="true">{view.visibility === 'PRIVATE' ? '🔒' : '👥'}</span> {view.visibility === 'PRIVATE' ? 'Private' : 'Shared'}</span>
              </div>
              <div className="sv-actions">
                {view.permissions?.canUpdate === true && <>
                  <button type="button" aria-label={'Rename ' + view.name} disabled={disabled} onClick={() => begin('rename', view)}>Rename</button>
                  <button type="button" aria-label={'Update filters for ' + view.name} disabled={disabled || !validCurrent} onClick={() => begin('update', view)}>Update filters</button>
                </>}
                {view.permissions?.canDelete === true && <button type="button" aria-label={'Delete ' + view.name} disabled={disabled} onClick={() => begin('delete', view)}>Delete</button>}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
