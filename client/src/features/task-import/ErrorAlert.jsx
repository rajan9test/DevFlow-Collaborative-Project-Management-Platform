export default function ErrorAlert({ error, onRetry, retryLabel = 'Try again', retryDisabled = false }) {
  const mappingErrors = Array.isArray(error?.details?.errors) ? error.details.errors : [];
  const rowErrors = Array.isArray(error?.details?.rows) ? error.details.rows : [];

  return (
    <div className="alert alert-error" role="alert">
      <p><strong>Something went wrong.</strong> {error?.message || 'Please try again.'}</p>

      {(error?.code || error?.status) && (
        <p className="field-hint">
          {error.code && <>Error code: <code>{error.code}</code></>}
          {error.code && error.status ? ' · ' : null}
          {error.status ? `HTTP ${error.status}` : null}
        </p>
      )}

      {mappingErrors.length > 0 && (
        <ul className="row-errors">
          {mappingErrors.map((item, index) => (
            <li key={`${item.field}-${index}`}><strong>{item.field}:</strong> {item.message}</li>
          ))}
        </ul>
      )}

      {rowErrors.length > 0 && (
        <p className="field-hint">
          {rowErrors.length} row(s) still need attention. Go back to the preview to see the exact problems.
        </p>
      )}

      {onRetry && (
        <button type="button" className="secondary" onClick={onRetry} disabled={retryDisabled}>
          {retryLabel}
        </button>
      )}
    </div>
  );
}
