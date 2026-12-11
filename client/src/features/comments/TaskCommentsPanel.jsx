import { useCallback, useEffect, useState } from 'react';
import { useOptionalPreferences } from '../../context/usePreferences.js';
import { formatDateTime } from '../../utils/dateTime.js';
import {
  createTaskComment, deleteTaskComment, editTaskComment, listTaskComments,
} from './api.js';
import './comments.css';

export default function TaskCommentsPanel({ taskId, currentUserId, canModerate = false }) {
  const preferences = useOptionalPreferences();
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 0, hasNextPage: false, hasPrevPage: false });
  const [page, setPage] = useState(1);
  const [draft, setDraft] = useState('');
  const [editingId, setEditingId] = useState('');
  const [editDraft, setEditDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');

  const loadComments = useCallback(async (requestedPage, signal) => {
    const response = await listTaskComments(taskId, { page: requestedPage, limit: 20, signal });
    const nextPagination = response.data?.pagination || {
      page: requestedPage, totalPages: 0, hasNextPage: false, hasPrevPage: false,
    };
    const lastPage = Math.max(1, nextPagination.totalPages || 0);
    if (requestedPage > lastPage) {
      setPage(lastPage);
      return;
    }
    setItems(response.data?.items || []);
    setPagination(nextPagination);
  }, [taskId]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    loadComments(page, controller.signal)
      .catch((reason) => {
        if (reason?.name !== 'AbortError') setError(reason?.message || 'Could not load comments.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [loadComments, page]);

  async function handleCreate(event) {
    event.preventDefault();
    if (!draft.trim() || saving) return;
    setSaving(true);
    setError('');
    try {
      await createTaskComment(taskId, draft);
      setDraft('');
      if (page !== 1) setPage(1);
      else await loadComments(1);
    } catch (reason) {
      setError(reason?.message || 'Could not post the comment.');
    } finally {
      setSaving(false);
    }
  }

  async function handleEdit(commentId) {
    if (!editDraft.trim() || saving) return;
    setSaving(true);
    setError('');
    try {
      await editTaskComment(commentId, editDraft);
      setEditingId('');
      setEditDraft('');
      await loadComments(page);
    } catch (reason) {
      setError(reason?.message || 'Could not update the comment.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(comment) {
    if (!window.confirm('Delete this comment?')) return;
    setBusyId(comment.id);
    setError('');
    try {
      await deleteTaskComment(comment.id);
      await loadComments(page);
    } catch (reason) {
      setError(reason?.message || 'Could not delete the comment.');
    } finally {
      setBusyId('');
    }
  }

  return (
    <section className="task-comments" aria-labelledby="task-comments-title">
      <header className="comments-heading">
        <div>
          <h3 id="task-comments-title">Comments</h3>
          <p>{pagination.total || 0} in this task</p>
        </div>
      </header>

      {error && <p className="comments-error" role="alert">{error}</p>}

      <form className="comment-compose" onSubmit={handleCreate}>
        <label className="visually-hidden" htmlFor="new-task-comment">Write a comment</label>
        <textarea
          id="new-task-comment"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          maxLength={2000}
          rows={3}
          placeholder="Share an update or ask a question…"
          disabled={saving}
        />
        <div className="comment-compose-footer">
          <small>{draft.length}/2000</small>
          <button type="submit" disabled={saving || !draft.trim()}>{saving ? 'Posting…' : 'Post comment'}</button>
        </div>
      </form>

      {loading ? <p className="comments-muted" role="status">Loading comments…</p> : null}
      {!loading && items.length === 0 ? <p className="comments-empty">No comments yet. Start the conversation.</p> : null}

      <ol className="comment-list">
        {items.map((comment) => {
          const isAuthor = Boolean(currentUserId && comment.authorId === currentUserId);
          const canDelete = isAuthor || canModerate;
          const isEditing = editingId === comment.id;
          return (
            <li className="comment-item" key={comment.id}>
              <div className="comment-avatar" aria-hidden="true">{(comment.author?.name || 'U').slice(0,1).toUpperCase()}</div>
              <div className="comment-body">
                <div className="comment-meta">
                  <strong>{comment.author?.name || 'Former member'}</strong>
                  <time dateTime={comment.createdAt}>{formatDateTime(comment.createdAt, preferences)}</time>
                  {comment.editedAt && !comment.deletedAt ? <span>Edited</span> : null}
                </div>
                {comment.deletedAt ? (
                  <p className="comment-deleted">This comment was deleted.</p>
                ) : isEditing ? (
                  <div className="comment-edit">
                    <textarea value={editDraft} maxLength={2000} rows={3} onChange={(event) => setEditDraft(event.target.value)} />
                    <div className="comment-actions">
                      <button type="button" onClick={() => { setEditingId(''); setEditDraft(''); }}>Cancel</button>
                      <button type="button" onClick={() => handleEdit(comment.id)} disabled={saving || !editDraft.trim()}>Save</button>
                    </div>
                  </div>
                ) : (
                  <p className="comment-content">{comment.content}</p>
                )}
                {!comment.deletedAt && !isEditing && (
                  <div className="comment-actions">
                    {isAuthor && <button type="button" onClick={() => { setEditingId(comment.id); setEditDraft(comment.content || ''); }}>Edit</button>}
                    {canDelete && <button type="button" className="comment-delete" onClick={() => handleDelete(comment)} disabled={busyId === comment.id}>Delete</button>}
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      {pagination.totalPages > 1 && (
        <nav className="comments-pagination" aria-label="Comment pages">
          <button type="button" onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={!pagination.hasPrevPage || loading}>Previous</button>
          <span>Page {pagination.page} of {pagination.totalPages}</span>
          <button type="button" onClick={() => setPage((value) => value + 1)} disabled={!pagination.hasNextPage || loading}>Next</button>
        </nav>
      )}
    </section>
  );
}
