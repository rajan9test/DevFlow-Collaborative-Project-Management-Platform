import { IMPORT_FIELD_DEFINITIONS } from './constants.js';

const FIELD_LABELS = Object.fromEntries(
  IMPORT_FIELD_DEFINITIONS.map((field) => [field.key, field.label])
);

function Cell({ value }) {
  const text = String(value ?? '').trim();
  return text ? <span>{text}</span> : <span className="muted">—</span>;
}

export default function PreviewTable({ preview }) {
  if (!preview) return null;

  const mappedFields = IMPORT_FIELD_DEFINITIONS.filter((field) => preview.mapping[field.key]);

  return (
    <div className="preview">
      <dl className="preview-summary" aria-label="Preview summary">
        <div>
          <dt>Rows in file</dt>
          <dd>{preview.summary.total}</dd>
        </div>
        <div className="is-valid">
          <dt>Ready to import</dt>
          <dd>{preview.summary.valid}</dd>
        </div>
        <div className={preview.summary.invalid > 0 ? 'is-invalid' : ''}>
          <dt>Rows with errors</dt>
          <dd>{preview.summary.invalid}</dd>
        </div>
      </dl>

      {preview.rows.length === 0 ? (
        <p className="empty-state">There are no rows to preview.</p>
      ) : (
        <div className="table-scroll" role="region" aria-label="Row preview" tabIndex={0}>
          <table className="preview-table">
            <caption className="visually-hidden">
              Task import preview with row-level validation
            </caption>
            <thead>
              <tr>
                <th scope="col">Row</th>
                <th scope="col">Status</th>
                {mappedFields.map((field) => (
                  <th key={field.key} scope="col">{field.label}</th>
                ))}
                <th scope="col">Problems</th>
              </tr>
            </thead>
            <tbody>
              {preview.rows.map((row) => {
                const invalid = row.errors.length > 0;

                return (
                  <tr key={row.rowNumber} className={invalid ? 'is-invalid' : ''}>
                    <th scope="row">{row.rowNumber}</th>
                    <td>
                      <span className={`badge ${invalid ? 'badge-error' : 'badge-ok'}`}>
                        {invalid ? 'Error' : 'Ready'}
                      </span>
                    </td>
                    {mappedFields.map((field) => (
                      <td key={field.key}><Cell value={row.values[field.key]} /></td>
                    ))}
                    <td>
                      {invalid ? (
                        <ul className="row-errors">
                          {row.errors.map((error, index) => (
                            <li key={`${error.field}-${index}`}>
                              <strong>{FIELD_LABELS[error.field] || error.field}:</strong> {error.message}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <span className="muted">None</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
