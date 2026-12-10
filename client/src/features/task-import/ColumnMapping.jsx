import { IMPORT_FIELD_DEFINITIONS } from './constants.js';

function sampleValue(headers, sampleRow, column) {
  if (!sampleRow || !column) return '';
  const index = headers.indexOf(column);
  if (index === -1) return '';
  const value = String(sampleRow[index] ?? '').trim();
  if (!value) return '';
  return value.length > 60 ? `${value.slice(0, 57)}…` : value;
}

export default function ColumnMapping({ headers, mapping, sampleRow, errors = [], disabled = false, onChange }) {
  const errorsByField = errors.reduce((grouped, error) => {
    if (!error?.field) return grouped;
    grouped[error.field] = grouped[error.field] || [];
    grouped[error.field].push(error);
    return grouped;
  }, {});

  return (
    <fieldset className="mapping" disabled={disabled}>
      <legend>Map file columns to task fields</legend>
      <p className="field-hint">
        Choose which column supplies each task field. Only Title is required; unmapped optional fields use their defaults.
      </p>

      <div className="mapping-grid">
        {IMPORT_FIELD_DEFINITIONS.map((field) => {
          const selectId = `mapping-${field.key}`;
          const hintId = `${selectId}-hint`;
          const errorId = `${selectId}-error`;
          const fieldErrors = errorsByField[field.key] || [];
          const example = sampleValue(headers, sampleRow, mapping[field.key]);

          return (
            <div className="mapping-field" key={field.key}>
              <label htmlFor={selectId}>
                {field.label}
                {field.required && <span aria-hidden="true"> *</span>}
                {field.required && <span className="visually-hidden"> (required)</span>}
              </label>

              <select
                id={selectId}
                value={mapping[field.key] || ''}
                aria-invalid={fieldErrors.length > 0 ? 'true' : undefined}
                aria-describedby={`${hintId}${fieldErrors.length > 0 ? ` ${errorId}` : ''}`}
                onChange={(event) => onChange(field.key, event.target.value)}
              >
                <option value="">Not mapped</option>
                {headers.map((header) => (
                  <option key={header} value={header}>{header}</option>
                ))}
              </select>

              <p id={hintId} className="field-hint">
                {field.hint}
                {example && <> Example: <span className="mapping-example">{example}</span></>}
              </p>

              {fieldErrors.length > 0 && (
                <p id={errorId} className="field-error">
                  {fieldErrors.map((error) => error.message).join(' ')}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}
