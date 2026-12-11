import { useCallback, useEffect, useState } from 'react';
import { useOptionalPreferences } from '../../context/usePreferences.js';
import { formatDate } from '../../utils/dateTime.js';
import {
  deleteTaskAttachment, downloadTaskAttachment, listTaskAttachments, uploadTaskAttachment,
} from './api.js';
import './attachments.css';

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ACCEPT = 'image/jpeg,image/png,image/gif,image/webp,application/pdf,text/plain';

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function TaskAttachments({ taskId }) {
  const preferences = useOptionalPreferences();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');

  const refresh = useCallback(async (signal) => {
    const response = await listTaskAttachments(taskId, { signal });
    setItems(Array.isArray(response.data) ? response.data : []);
  }, [taskId]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    refresh(controller.signal)
      .catch((reason) => {
        if (reason?.name !== 'AbortError') setError(reason?.message || 'Could not load attachments.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [refresh]);

  async function handleUpload(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size === 0) { setError('Choose a non-empty file.'); return; }
    if (file.size > MAX_FILE_SIZE) { setError('Files must be 10 MB or smaller.'); return; }
    setUploading(true);
    setError('');
    try {
      await uploadTaskAttachment(taskId, file);
      await refresh();
    } catch (reason) {
      setError(reason?.message || 'Upload failed.');
    } finally {
      setUploading(false);
    }
  }

  async function handleDownload(item) {
    setBusyId(item.id);
    setError('');
    try {
      const { blob, filename } = await downloadTaskAttachment(item.id);
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = filename || item.originalName || 'attachment';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(objectUrl);
    } catch (reason) {
      setError(reason?.message || 'Download failed.');
    } finally {
      setBusyId('');
    }
  }

  async function handleDelete(item) {
    if (!window.confirm(`Delete "${item.originalName}"?`)) return;
    setBusyId(item.id);
    setError('');
    try {
      await deleteTaskAttachment(item.id);
      setItems((current) => current.filter((entry) => entry.id !== item.id));
    } catch (reason) {
      setError(reason?.message || 'Delete failed.');
    } finally {
      setBusyId('');
    }
  }

  return (
    <section className="task-attachments" aria-labelledby="task-attachments-title">
      <div className="attachments-heading">
        <div>
          <h3 id="task-attachments-title">Attachments</h3>
          <p>Files shared with this task</p>
        </div>
        <label className={`attachment-upload${uploading ? ' is-disabled' : ''}`}>
          {uploading ? 'Uploading…' : '＋ Add file'}
          <input type="file" accept={ACCEPT} disabled={uploading} onChange={handleUpload} />
        </label>
      </div>

      {error && <p className="attachments-error" role="alert">{error}</p>}
      {loading ? <p className="attachments-muted" role="status">Loading attachments…</p> : null}
      {!loading && items.length === 0 ? <p className="attachments-empty">No files attached yet.</p> : null}

      {items.length > 0 && (
        <ul className="attachment-list">
          {items.map((item) => (
            <li key={item.id} className="attachment-item">
              <span className="attachment-file-icon" aria-hidden="true">↗</span>
              <span className="attachment-file-info">
                <strong>{item.originalName}</strong>
                <small>{formatBytes(item.size)} · {formatDate(item.createdAt, preferences)}</small>
              </span>
              <button type="button" onClick={() => handleDownload(item)} disabled={busyId === item.id}>
                Download
              </button>
              {item.canDelete && (
                <button type="button" className="attachment-delete" onClick={() => handleDelete(item)} disabled={busyId === item.id}>
                  Delete
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
