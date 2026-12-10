import { apiRequest } from '../../lib/api.js';

export function listTaskComments(taskId, { page = 1, limit = 20, ...options } = {}) {
  const query = new URLSearchParams({ page: String(page), limit: String(limit) });
  return apiRequest(`/tasks/${encodeURIComponent(taskId)}/comments?${query}`, options);
}
export function createTaskComment(taskId, content, options = {}) {
  return apiRequest(`/tasks/${encodeURIComponent(taskId)}/comments`, {
    method: 'POST', body: { content }, ...options,
  });
}
export function editTaskComment(commentId, content, options = {}) {
  return apiRequest(`/comments/${encodeURIComponent(commentId)}`, {
    method: 'PATCH', body: { content }, ...options,
  });
}
export function deleteTaskComment(commentId, options = {}) {
  return apiRequest(`/comments/${encodeURIComponent(commentId)}`, {
    method: 'DELETE', ...options,
  });
}
