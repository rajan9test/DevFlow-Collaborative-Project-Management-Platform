import { apiRequest } from '../../api/client';

export function fetchTasks(params = {}) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      search.set(key, String(value));
    }
  }
  const qs = search.toString();
  return apiRequest(`/api/tasks${qs ? `?${qs}` : ''}`);
}

export function createTask(payload) {
  return apiRequest('/api/tasks', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export function updateTask(id, payload) {
  return apiRequest(`/api/tasks/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload)
  });
}

export function removeTaskLabel(taskId, labelId) {
  return apiRequest(`/api/tasks/${taskId}/labels/${labelId}`, {
    method: 'DELETE'
  });
}

export function deleteTask(id) {
  return apiRequest(`/api/tasks/${id}`, {
    method: 'DELETE'
  });
}

export function fetchLabels(projectId) {
  const qs = projectId ? `?projectId=${encodeURIComponent(projectId)}` : '';
  return apiRequest(`/api/labels${qs}`);
}

export function createLabel(payload) {
  return apiRequest('/api/labels', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export function updateLabel(id, payload) {
  return apiRequest(`/api/labels/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload)
  });
}

export function deleteLabel(id) {
  return apiRequest(`/api/labels/${id}`, {
    method: 'DELETE'
  });
}
