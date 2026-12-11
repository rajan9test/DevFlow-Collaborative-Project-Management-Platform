import { useState } from 'react';
import { schemas, validateFilters } from './filters.js';
import './savedViews.css';

export default function FilterControls({ scope, filters, onApply, invalid = [] }) {
  // The parent keys this component by the canonical URL so back/forward resets draft inputs.
  const [draft, setDraft] = useState(filters);
  const [error, setError] = useState('');
  return (
    <form className="sv-filters" onSubmit={event => {
      event.preventDefault();
      const candidate = Object.fromEntries(Object.entries(draft).filter(([, value]) => value.trim()));
      const result = validateFilters(scope, candidate);
      if (!result.valid) { setError('Invalid filter: ' + result.invalid.join(', ')); return; }
      setError(''); onApply(result.filters);
    }}>
      <h2>Current filters</h2>
      {invalid.length > 0 && <p role="alert" className="sv-error">Invalid URL filters: {invalid.join(', ')}. Apply valid filters or clear them.</p>}
      {error && <p role="alert" className="sv-error">{error}</p>}
      <div className="sv-filter-grid">
        {Object.entries(schemas[scope]).map(([key, field]) => <label key={key}>{field.label}
          {field.options ? <select value={draft[key] ?? ''} onChange={event => setDraft(previous => ({ ...previous, [key]: event.target.value }))}>
            <option value="">All</option>
            {field.options.map(value => <option key={value} value={value}>{value.replaceAll('_', ' ')}</option>)}
          </select> : <input value={draft[key] ?? ''} onChange={event => setDraft(previous => ({ ...previous, [key]: event.target.value }))} />}
        </label>)}
      </div>
      <div className="sv-actions">
        <button type="submit">Apply filters</button>
        <button type="button" onClick={() => { setDraft({}); setError(''); onApply({}); }}>Clear filters</button>
      </div>
    </form>
  );
}
