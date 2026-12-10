import { useEffect, useRef, useState } from 'react';
import { commitTaskImport, previewTaskImport } from './api.js';
import ColumnMapping from './ColumnMapping.jsx';
import ErrorAlert from './ErrorAlert.jsx';
import FileDropzone from './FileDropzone.jsx';
import PreviewTable from './PreviewTable.jsx';
import StepIndicator from './StepIndicator.jsx';
import { parseCsv } from './csv.js';
import { readFileText, validateImportFile } from './file-validation.js';
import { suggestMapping, validateMapping } from './mapping.js';

const STEP_TITLES = {
  select: 'Choose a file',
  map: 'Map your columns',
  preview: 'Review the preview',
  confirm: 'Confirm the import',
  result: 'Import complete',
};

function createInitialState() {
  const randomUUID = globalThis.crypto?.randomUUID?.bind(globalThis.crypto);
  const idempotencyKey = randomUUID ? randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (character) => {
    const random = Math.floor(Math.random() * 16);
    return (character === 'x' ? random : (random & 0x3) | 0x8).toString(16);
  });
  return {
  step: 'select',
  file: null,
  fileText: '',
  parsed: null,
  mapping: {},
  fileError: '',
  mappingErrors: [],
  preview: null,
  previewError: null,
  commitError: null,
  result: null,
  confirmed: false,
  loading: false,
  idempotencyKey,
  };
}

export default function TaskImportWizard({ projectId, onImported }) {
  const [state, setState] = useState(createInitialState);
  const [projectIdInput, setProjectIdInput] = useState('');
  const headingRef = useRef(null);
  const effectiveProjectId = (projectId || projectIdInput).trim();

  const update = (patch) => setState((current) => ({ ...current, ...patch }));

  useEffect(() => {
    headingRef.current?.focus();
  }, [state.step]);

  async function handleFileSelected(file) {
    const validation = validateImportFile(file);

    if (!validation.valid) {
      update({ file, idempotencyKey: createInitialState().idempotencyKey, fileText: '', parsed: null, fileError: validation.error, preview: null, previewError: null });
      return;
    }

    try {
      const text = await readFileText(file);
      const parsed = parseCsv(text);

      if (parsed.rows.length === 0) {
        update({
          file,
          fileText: '',
          parsed: null,
          fileError: 'The file has a header row but no task rows to import.',
          preview: null,
          previewError: null,
        });
        return;
      }

      update({
        step: 'map',
        file,
        idempotencyKey: createInitialState().idempotencyKey,
        fileText: text,
        parsed,
        mapping: suggestMapping(parsed.headers),
        fileError: '',
        mappingErrors: [],
        preview: null,
        previewError: null,
        commitError: null,
        confirmed: false,
      });
    } catch (error) {
      update({
        file,
        fileText: '',
        parsed: null,
        fileError: error?.message || 'Could not read the selected file.',
        preview: null,
        previewError: null,
      });
    }
  }

  function handleMappingChange(field, column) {
    setState((current) => {
      const mapping = { ...current.mapping };
      if (column) mapping[field] = column;
      else delete mapping[field];

      return { ...current, mapping, mappingErrors: [], preview: null, previewError: null };
    });
  }

  async function handlePreview() {
    if (!effectiveProjectId) {
      update({ mappingErrors: [{ field: 'projectId', message: 'Enter a project ID before previewing.' }] });
      return;
    }

    const mappingErrors = validateMapping(state.mapping);
    if (mappingErrors.length > 0) {
      update({ mappingErrors });
      return;
    }

    update({ loading: true, previewError: null, mappingErrors: [] });

    try {
      const response = await previewTaskImport(effectiveProjectId, {
        csvText: state.fileText,
        mapping: state.mapping,
      });

      update({ loading: false, preview: response.data, confirmed: false, step: 'preview' });
    } catch (error) {
      if (error?.status === 400 && error?.code === 'INVALID_MAPPING' && Array.isArray(error.details?.errors)) {
        update({ loading: false, mappingErrors: error.details.errors });
      } else {
        update({ loading: false, previewError: error });
      }
    }
  }

  function handleGoToConfirm() {
    if (state.preview && state.preview.summary.invalid === 0) {
      update({ step: 'confirm', confirmed: false, commitError: null });
    }
  }

  async function handleCommit() {
    if (!state.confirmed || state.loading) return;

    update({ loading: true, commitError: null });

    try {
      const response = await commitTaskImport(effectiveProjectId, {
        csvText: state.fileText,
        mapping: state.mapping,
        confirm: true,
        idempotencyKey: state.idempotencyKey,
      });

      update({ loading: false, result: response.data, step: 'result' });
      onImported?.(response.data);
    } catch (error) {
      update({ loading: false, commitError: error });
    }
  }

  function startOver() {
    setState(createInitialState());
  }

  const { step, parsed, mapping, preview, loading } = state;

  return (
    <section className="import-wizard" aria-label="Task import">
      <StepIndicator current={step} />

      <div className="wizard-panel">
        <h2 id="import-step-title" tabIndex={-1} ref={headingRef} className="wizard-title">
          {STEP_TITLES[step]}
        </h2>

        {step === 'select' && (
          <div className="wizard-step">
            {!projectId && (
              <div className="field">
                <label htmlFor="import-project-id">Project ID</label>
                <input
                  id="import-project-id"
                  name="projectId"
                  value={projectIdInput}
                  placeholder="Paste the ID of the project you are importing into"
                  onChange={(event) => setProjectIdInput(event.target.value)}
                  aria-describedby="import-project-id-hint"
                />
                <p id="import-project-id-hint" className="field-hint">
                  The project ID is checked by the server; you can only import into a project your account can access.
                </p>
              </div>
            )}

            <FileDropzone
              file={state.file}
              error={state.fileError}
              disabled={loading}
              onFileSelected={handleFileSelected}
            />
          </div>
        )}

        {step === 'map' && parsed && (
          <form
            className="wizard-step"
            onSubmit={(event) => { event.preventDefault(); handlePreview(); }}
            noValidate
          >
            <p className="wizard-context">
              Read <strong>{parsed.rows.length}</strong> row(s) from <strong>{state.file?.name}</strong>. Columns found: {parsed.headers.join(', ')}.
            </p>

            <ColumnMapping
              headers={parsed.headers}
              mapping={mapping}
              sampleRow={parsed.rows[0]}
              errors={state.mappingErrors}
              disabled={loading}
              onChange={handleMappingChange}
            />

            {state.mappingErrors.some((error) => error.field === 'projectId') && (
              <p className="field-error" role="alert">
                {state.mappingErrors.find((error) => error.field === 'projectId').message}
              </p>
            )}

            {state.previewError && (
              <ErrorAlert error={state.previewError} onRetry={handlePreview} retryLabel="Retry preview" retryDisabled={loading} />
            )}

            <div className="wizard-actions">
              <button type="button" className="secondary" onClick={() => update({ step: 'select' })} disabled={loading}>
                Choose a different file
              </button>
              <button type="submit" className="primary" disabled={loading}>
                {loading ? 'Validating…' : 'Preview import'}
              </button>
            </div>
          </form>
        )}

        {step === 'preview' && preview && (
          <div className="wizard-step">
            <PreviewTable preview={preview} />

            {preview.summary.invalid > 0 ? (
              <p className="notice notice-warning" role="status">
                Fix the rows marked with errors, then adjust the mapping or file and preview again. Nothing has been saved yet.
              </p>
            ) : (
              <p className="notice notice-ok" role="status">
                All {preview.summary.valid} row(s) passed validation. Nothing has been saved yet.
              </p>
            )}

            <div className="wizard-actions">
              <button type="button" className="secondary" onClick={() => update({ step: 'map' })}>
                Back to mapping
              </button>
              <button
                type="button"
                className="primary"
                onClick={handleGoToConfirm}
                disabled={preview.summary.invalid > 0}
              >
                Continue to confirm
              </button>
            </div>
          </div>
        )}

        {step === 'confirm' && preview && (
          <div className="wizard-step">
            <p className="wizard-context">
              You are about to create <strong>{preview.summary.valid}</strong> task(s) in project{' '}
              <code>{effectiveProjectId}</code>. This is the last step before tasks are saved.
            </p>

            <label className="checkbox">
              <input
                type="checkbox"
                checked={state.confirmed}
                onChange={(event) => update({ confirmed: event.target.checked })}
                disabled={loading}
              />
              I reviewed the preview and want to import these tasks.
            </label>

            {state.commitError && (
              <>
                <ErrorAlert error={state.commitError} onRetry={handleCommit} retryLabel="Retry import" retryDisabled={loading || !state.confirmed} />
                {state.commitError.code === 'IMPORT_HAS_ERRORS' && (
                  <button type="button" className="secondary" onClick={() => update({ step: 'preview' })}>
                    Back to preview
                  </button>
                )}
              </>
            )}

            <div className="wizard-actions">
              <button type="button" className="secondary" onClick={() => update({ step: 'preview' })} disabled={loading}>
                Back to preview
              </button>
              <button type="button" className="primary" onClick={handleCommit} disabled={!state.confirmed || loading}>
                {loading ? 'Importing…' : `Import ${preview.summary.valid} task(s)`}
              </button>
            </div>
          </div>
        )}

        {step === 'result' && state.result && (
          <div className="wizard-step">
            <div className="alert alert-success" role="status">
              <p>
                {state.result.idempotentReplay ? 'This import was already completed. ' : 'Imported '}
                <strong>{state.result.imported}</strong> task(s) into project{' '}
                <code>{state.result.projectId}</code>.
              </p>
            </div>
            <div className="wizard-actions">
              <button type="button" className="primary" onClick={startOver}>
                Import another file
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
