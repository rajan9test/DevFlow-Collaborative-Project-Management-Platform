import { useEffect, useRef, useState } from 'react';
import {
  deleteAttachmentById,
  downloadAttachmentFile,
  fetchTaskAttachments
} from '../api/attachments.js';

const ADMIN_ROLES = new Set(['ADMIN', 'OWNER']);

function formatBytes(bytes) {
  if (typeof bytes !== 'number' || Number.isNaN(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${value.toFixed(1)} ${units[unitIndex]}`;
}

function canDeleteAttachment(attachment, currentUser) {
  if (typeof attachment.canDelete === 'boolean') {
    return attachment.canDelete;
  }
  if (!currentUser?.id) return false;
  if (attachment.uploaderId === currentUser.id) return true;
  return ADMIN_ROLES.has(String(currentUser.role || '').toUpperCase());
}

export default function AttachmentList({
  taskId,
  initialAttachments = [],
  currentUser = null,
  token = '',
  organizationId = '',
  projectId = '',
  onDeleted,
  api = {
    fetchTaskAttachments,
    downloadAttachmentFile,
    deleteAttachmentById
  }
}) {
  const [attachments, setAttachments] = useState(initialAttachments);
  const [isLoadingList, setIsLoadingList] = useState(Boolean(taskId && initialAttachments.length === 0));
  const [downloadingIds, setDownloadingIds] = useState(() => new Set());
  const [deletingIds, setDeletingIds] = useState(() => new Set());
  const [confirmingId, setConfirmingId] = useState(null);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  const activeDownloadsRef = useRef(new Set());
  const activeDeletesRef = useRef(new Set());

  useEffect(() => {
    setAttachments(initialAttachments);
  }, [initialAttachments]);

  useEffect(() => {
    if (!taskId || !token) {
      setIsLoadingList(false);
      return undefined;
    }

    const controller = new AbortController();
    setIsLoadingList(true);
    setErrorMessage('');

    api
      .fetchTaskAttachments(taskId, {
        token,
        organizationId,
        projectId,
        signal: controller.signal
      })
      .then((items) => {
        setAttachments(items);
      })
      .catch((err) => {
        if (err.name !== 'AbortError') {
          setErrorMessage(err.message || 'Unable to load attachments');
        }
      })
      .finally(() => {
        setIsLoadingList(false);
      });

    return () => controller.abort();
  }, [taskId, token, organizationId, projectId]);

  async function handleDownload(attachment) {
    if (activeDownloadsRef.current.has(attachment.id)) return;

    activeDownloadsRef.current.add(attachment.id);
    setDownloadingIds(new Set(activeDownloadsRef.current));
    setErrorMessage('');
    setStatusMessage('');

    try {
      const result = await api.downloadAttachmentFile(attachment.id, {
        token,
        organizationId,
        projectId,
        fallbackName: attachment.originalName
      });
      setStatusMessage(`Downloaded "${result.filename}".`);
    } catch (err) {
      setErrorMessage(err.message || `Failed to download "${attachment.originalName}".`);
    } finally {
      activeDownloadsRef.current.delete(attachment.id);
      setDownloadingIds(new Set(activeDownloadsRef.current));
    }
  }

  async function handleConfirmDelete(attachment) {
    if (activeDeletesRef.current.has(attachment.id)) return;

    activeDeletesRef.current.add(attachment.id);
    setDeletingIds(new Set(activeDeletesRef.current));
    setErrorMessage('');
    setStatusMessage('');

    try {
      await api.deleteAttachmentById(attachment.id, {
        token,
        organizationId,
        projectId
      });
      setAttachments((prev) => prev.filter((item) => item.id !== attachment.id));
      setConfirmingId(null);
      setStatusMessage(`Deleted "${attachment.originalName}".`);
      onDeleted?.(attachment.id);
    } catch (err) {
      setErrorMessage(err.message || `Failed to delete "${attachment.originalName}".`);
    } finally {
      activeDeletesRef.current.delete(attachment.id);
      setDeletingIds(new Set(activeDeletesRef.current));
    }
  }

  return (
    <section className="attachment-panel" aria-label="Task attachments">
      <div className="attachment-panel-header">
        <div>
          <p className="eyebrow">ATTACHMENTS</p>
          <h2>Project Files</h2>
        </div>
        <span className="attachment-count">{attachments.length} file(s)</span>
      </div>

      {statusMessage && (
        <div className="attachment-alert attachment-alert-success" role="status">
          <span>{statusMessage}</span>
          <button
            type="button"
            className="attachment-alert-close"
            onClick={() => setStatusMessage('')}
            aria-label="Dismiss success message"
          >
            Dismiss
          </button>
        </div>
      )}

      {errorMessage && (
        <div className="attachment-alert attachment-alert-error" role="alert">
          <span>{errorMessage}</span>
          <button
            type="button"
            className="attachment-alert-close"
            onClick={() => setErrorMessage('')}
            aria-label="Dismiss error message"
          >
            Dismiss
          </button>
        </div>
      )}

      {isLoadingList ? (
        <p className="attachment-empty">Loading attachments...</p>
      ) : attachments.length === 0 ? (
        <p className="attachment-empty">No attachments found for this task.</p>
      ) : (
        <ul className="attachment-list">
          {attachments.map((attachment) => {
            const isDownloading = downloadingIds.has(attachment.id);
            const isDeleting = deletingIds.has(attachment.id);
            const isConfirming = confirmingId === attachment.id;
            const allowDelete = canDeleteAttachment(attachment, currentUser);

            return (
              <li key={attachment.id} className="attachment-item">
                <div className="attachment-meta">
                  <strong className="attachment-name">{attachment.originalName}</strong>
                  <span className="attachment-submeta">
                    {attachment.mimeType || 'application/octet-stream'} · {formatBytes(attachment.size)}
                  </span>
                </div>

                <div className="attachment-actions">
                  <button
                    type="button"
                    className="attachment-btn attachment-btn-download"
                    onClick={() => handleDownload(attachment)}
                    disabled={isDownloading || isDeleting}
                  >
                    {isDownloading ? 'Downloading...' : 'Download'}
                  </button>

                  {allowDelete && !isConfirming && (
                    <button
                      type="button"
                      className="attachment-btn attachment-btn-delete"
                      onClick={() => {
                        setErrorMessage('');
                        setConfirmingId(attachment.id);
                      }}
                      disabled={isDeleting || isDownloading}
                    >
                      Delete
                    </button>
                  )}

                  {allowDelete && isConfirming && (
                    <div className="attachment-confirm" role="group" aria-label={`Confirm delete ${attachment.originalName}`}>
                      <span className="attachment-confirm-text">Delete file?</span>
                      <button
                        type="button"
                        className="attachment-btn attachment-btn-confirm"
                        onClick={() => handleConfirmDelete(attachment)}
                        disabled={isDeleting}
                      >
                        {isDeleting ? 'Deleting...' : 'Confirm'}
                      </button>
                      <button
                        type="button"
                        className="attachment-btn attachment-btn-cancel"
                        onClick={() => setConfirmingId(null)}
                        disabled={isDeleting}
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
