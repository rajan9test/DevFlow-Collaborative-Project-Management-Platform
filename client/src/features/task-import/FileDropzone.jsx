import { useRef, useState } from 'react';
import { ACCEPTED_FILE_EXTENSIONS, MAX_FILE_SIZE_BYTES } from './constants.js';
import { formatBytes } from './file-validation.js';

export default function FileDropzone({ file, error, disabled = false, onFileSelected }) {
  const inputRef = useRef(null);
  const [dragging, setDragging] = useState(false);
  const helpId = 'import-file-help';
  const errorId = 'import-file-error';

  function handleDrop(event) {
    event.preventDefault();
    setDragging(false);
    if (disabled) return;
    const dropped = event.dataTransfer?.files?.[0];
    if (dropped) onFileSelected(dropped);
  }

  return (
    <div
      className={`dropzone${dragging ? ' is-dragging' : ''}${error ? ' has-error' : ''}`}
      onDragEnter={(event) => { event.preventDefault(); if (!disabled) setDragging(true); }}
      onDragOver={(event) => event.preventDefault()}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
    >
      <input
        ref={inputRef}
        id="import-file-input"
        className="visually-hidden"
        type="file"
        accept={`${ACCEPTED_FILE_EXTENSIONS.join(',')},text/csv,text/tab-separated-values`}
        disabled={disabled}
        aria-describedby={`${helpId}${error ? ` ${errorId}` : ''}`}
        aria-invalid={error ? 'true' : undefined}
        onChange={(event) => {
          const selected = event.target.files?.[0];
          if (selected) onFileSelected(selected);
          event.target.value = '';
        }}
      />

      <p className="dropzone-icon" aria-hidden="true">⇪</p>
      <p className="dropzone-copy">
        <label htmlFor="import-file-input" className="dropzone-action">Choose a CSV or TSV file</label>
        {' '}or drag and drop it here
      </p>
      <p id={helpId} className="field-hint">
        {ACCEPTED_FILE_EXTENSIONS.join(' or ')} · up to {formatBytes(MAX_FILE_SIZE_BYTES)} · the first row must contain column names.
      </p>
      {file && (
        <p className="dropzone-file">Selected: <strong>{file.name}</strong> ({formatBytes(file.size)})</p>
      )}
      {error && <p id={errorId} className="field-error" role="alert">{error}</p>}
    </div>
  );
}
